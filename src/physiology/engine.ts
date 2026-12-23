/**
 * Respiratory engine. Fixed-step, deterministic, fully serialisable.
 *
 * Latent state is advanced at 100 Hz and recorded at `fs` Hz into a Trace. Sensors, graphics and the
 * dataset exporter only ever read the Trace, so everything on screen comes from one physiological state.
 */
import { Rng, clamp, smooth } from '../core/rng';
import { AIRWAY, levelResistance, snoreDrive, tubeLaw } from './airway';
import { GasState, gasInit, gasStep, saturation, GAS } from './gas';
import { MECHANICS, muscleShape, recoil } from './mechanics';
import { chemoDrive, NEURAL } from './neural';
import { Params, Posture, POSTURE_SHIFT, RespEvent, Schedule, Stage, STAGE_SHIFT } from './types';

export const DT = 0.01;
export const CHANNELS = ['drive', 'pmus', 'gg', 'av', 'ao', 'ah', 'rua', 'flow', 'flowN', 'flowO', 'vol', 'rc', 'ab', 'ppl', 'sao2', 'spo2', 'paco2', 'pao2', 'co2nose', 'hr', 'snore', 'arousal', 'lat', 'beat'] as const;
export type Channel = (typeof CHANNELS)[number];
export type Trace = { fs: number; n: number; t0: number } & Record<Channel, Float32Array>;

const RING = 400, RHZ = 10; // 40 s of delay memory at 10 Hz
export interface EngineState {
  i: number; phase: number; period: number; amp: number; V: number; Q: number; av: number; ao: number; ah: number;
  gg: number; g: GasState; pc: number; pp: number; hyp: number; rCO2: number[]; rSat: number[]; ri: number; spo2: number;
  vtMin: number; vtMax: number; vt: number; hr: number; beatPhase: number; ar: number; arTarget: number; arEnd: number; lf: number;
  rng: number; gate: number; co2n: number; exhaled: number; hrA: number; apneaT: number; ev: number;
}
export function initState(seed: number, p: Params): EngineState {
  const g = gasInit(); const s = saturation(g.pao2 - GAS.AaDO2) * 100;
  return { i: 0, phase: 0, period: 60 / p.rate, amp: 1, V: 0, Q: 0, av: 0.98, ao: 0.98, ah: 0.98, gg: 0.4, g, pc: g.paco2, pp: g.paco2, hyp: s,
    rCO2: new Array(RING).fill(g.paco2), rSat: new Array(RING).fill(s), ri: 0, spo2: s, vtMin: 0, vtMax: 0, vt: 0.45, hr: p.hr, beatPhase: 0,
    ar: 0, arTarget: 0, arEnd: -1, lf: 0, rng: seed >>> 0, gate: 1, co2n: 0, exhaled: 0, hrA: 0, apneaT: 0, ev: -1 };
}
export const cloneState = (s: EngineState): EngineState => ({ ...s, g: { ...s.g }, rCO2: s.rCO2.slice(), rSat: s.rSat.slice() });

/** Tonic dilator activity and closing-pressure shift by stage. REM atonia raises collapsibility; N3 tends to lower it. */
export const STAGE: Record<Stage, { gg: number; pc: number; drive: number; noise: number; hr: number }> = {
  W: { gg: 1, pc: STAGE_SHIFT.W, drive: 1.06, noise: 1.6, hr: 6 }, N1: { gg: 0.55, pc: STAGE_SHIFT.N1, drive: 1, noise: 1.3, hr: 2 },
  N2: { gg: 0.42, pc: STAGE_SHIFT.N2, drive: 1, noise: 0.8, hr: 0 }, N3: { gg: 0.46, pc: STAGE_SHIFT.N3, drive: 0.98, noise: 0.45, hr: -3 },
  R: { gg: 0.2, pc: STAGE_SHIFT.R, drive: 0.94, noise: 2.1, hr: 4 },
};
const POSTURE: Record<Posture, number> = { supine: 0, left: POSTURE_SHIFT, right: POSTURE_SHIFT };

/** Scripted disturbance of an event at time t: closing-pressure shift (cmH2O, toward collapse) and drive gate. */
export function eventForcing(e: RespEvent, t: number): { shift: number; gate: number } {
  if (t < e.start - 10 || t > e.end + 1) return { shift: 0, gate: 1 };
  const D = e.end - e.start, on = smooth(e.start - 9, e.start, t), off = 1 - smooth(e.end - 0.05, e.end + 0.45, t);
  switch (e.type) {
    // Narrowing is progressive over the breaths before the event, then complete.
    case 'obstructive-apnea': return { shift: (11.1 * Math.pow(on, 0.55) + 7.5 * smooth(e.start - 1.2, e.start + 0.3, t)) * off, gate: 1 };
    case 'obstructive-hypopnea': return { shift: (11.75 + 0.32 * (e.sev - 1)) * Math.pow(on, 0.5) * off, gate: 1 };
    case 'flow-limitation': return { shift: 10.9 * Math.pow(on, 0.5) * off, gate: 1 };
    case 'snoring': return { shift: 9.6 * Math.pow(on, 0.5) * off, gate: 1 };
    case 'central-apnea': return { shift: 1.5 * on * off, gate: t < e.start || t > e.end ? 1 : 0 };
    case 'central-hypopnea': { const k = 0.36 / e.sev; return { shift: 0, gate: 1 - (1 - k) * smooth(e.start - 1, e.start + 1.5, t) * (1 - smooth(e.end - 0.5, e.end + 0.5, t)) }; }
    case 'mixed-apnea': { const sw = e.start + 0.5 * D; return { shift: 18.6 * smooth(e.start - 0.2, e.start + 3, t) * off, gate: t < e.start || t >= sw ? 1 : 0 }; }
  }
}
function at<T extends { t: number }>(a: T[], t: number): T { let r = a[0]; for (const x of a) { if (x.t <= t) r = x; else break; } return r; }

export class Engine {
  s: EngineState; private evs: RespEvent[]; private ei = 0;
  constructor(public p: Params, public sch: Schedule, s?: EngineState) {
    this.s = s ? cloneState(s) : initState(sch.seed, p); this.evs = sch.events.slice().sort((a, b) => a.start - b.start);
  }
  /** Current value set, valid after step(). */
  out: Record<Channel, number> = Object.fromEntries(CHANNELS.map(c => [c, 0])) as Record<Channel, number>;
  step() {
    const s = this.s, p = this.p, t = s.i * DT, rng = new Rng(s.rng);
    while (this.ei < this.evs.length && this.evs[this.ei].end + 1.5 < t) this.ei++;
    const e = this.evs[this.ei], near = e && t >= e.start - 10 ? e : undefined;
    const st = STAGE[at(this.sch.stages, t).stage], pos = at(this.sch.postures, t).posture;
    const f = near ? eventForcing(near, t) : { shift: 0, gate: 1 };
    // --- arousal at event end, with random occurrence, size and duration carried by the event
    if (near && near.arousal && t >= near.end - 0.25 && s.ev !== near.id && (near.type.startsWith('central') || Math.min(s.av, s.ao, s.ah) < 0.35)) { s.ev = near.id; s.arTarget = near.arousalMag; s.arEnd = t + 3.5 + 6 * near.arousalMag * (0.6 + 0.8 * rng.next()); }
    if (t > s.arEnd) s.arTarget = 0;
    s.ar += (s.arTarget - s.ar) * DT / (s.arTarget > s.ar ? 0.5 : 3.2);
    // --- neural drive
    const chem = chemoDrive(s.pc, s.pp, s.hyp, p.gain) * p.drive * st.drive;
    // the gate closes at once but a breath already under way relaxes passively; it reopens on the next breath
    s.gate += (f.gate - s.gate) * DT / 0.18;
    const drive = (chem + 0.55 * s.ar) * (s.gate < 0.02 ? 0 : s.gate);
    if (drive <= 0.001) { if (s.phase > 0.45) s.phase = 0.999; }
    // --- rhythm
    s.phase += DT / s.period;
    if (s.phase >= 1) {
      if (drive > 0.001) {
        s.phase = 0; const rr = p.rate * (1 + 0.12 * (Math.min(drive, 2.2) - 1)) * (1 + 0.045 * st.noise * p.noise * rng.normal());
        s.period = clamp(60 / rr, 1.6, 12); s.amp = clamp(1 + 0.055 * st.noise * p.noise * rng.normal(), 0.6, 1.4);
        s.vt = clamp(s.vtMax - s.vtMin, 0, 3); s.vtMin = s.vtMax = s.V;
      } else s.phase = 0.999;
    }
    const pm = MECHANICS.P1 * drive * s.amp * (s.phase >= 0.999 ? 0 : muscleShape(s.phase, 0.4, s.period));
    // --- upper airway muscle activity (genioglossus): tonic by stage, phasic with drive, reflex to negative pressure
    const suck = clamp(-s.Q * AIRWAY.Rnasal / 8);
    const ggT = st.gg * (0.75 + 0.25 * Math.min(drive, 2)) + 0.12 * suck * st.gg + 0.9 * s.ar + 0.5 * p.stim;
    s.gg += (ggT - s.gg) * DT / 0.35;
    // --- closing pressures and level areas
    const base = AIRWAY.PC0 + p.collapsibility + (st.pc + POSTURE[pos]) * (near ? 0.12 : 1) - 5 * (s.gg - st.gg) + 6 * p.narrowing;
    const w = near ? near.w : { v: 1, o: 0.7, h: 0.3 };
    const help = 9 * p.advance, paw = 15 * p.splint;
    const pcV = base + f.shift * w.v + 7 * p.palate - 0.7 * help, pcO = base + f.shift * w.o + 9 * p.tongue - help - 5 * p.stim, pcH = base + f.shift * w.h + 5 * p.tongue - 0.6 * help;
    const n2 = 1 - 0.7 * p.narrowing;
    const aV = AIRWAY.A0.v * s.av * n2, aO = AIRWAY.A0.o * s.ao * n2 * (1 - 0.55 * p.tongue), aH = AIRWAY.A0.h * s.ah;
    const rV = levelResistance(AIRWAY.k.v, aV), rO = levelResistance(AIRWAY.k.o, aO), rH = levelResistance(AIRWAY.k.h, aH);
    const gN = 1 / (AIRWAY.Rnasal + rV), gO = AIRWAY.Gmouth * p.oral, rUp = 1 / (gN + gO), fN = gN / (gN + gO);
    const rUA = rUp + rO + rH;
    // --- flow and volume
    const pel = recoil(s.V, p.compliance), rTot = rUA + MECHANICS.Rlow + MECHANICS.K2 * Math.abs(s.Q);
    s.Q = clamp((pm - pel + paw * 0.35) / rTot, -2.5, 2.5);
    s.V = clamp(s.V + s.Q * DT, MECHANICS.Vmin, MECHANICS.Vmax);
    s.vtMin = Math.min(s.vtMin, s.V); s.vtMax = Math.max(s.vtMax, s.V);
    const Qn = s.Q * fN, Qo = s.Q - Qn;
    // --- wall motion: each level relaxes toward its tube-law area at the local luminal pressure
    const pV = paw - Qn * (AIRWAY.Rnasal + 0.5 * Math.min(rV, 60)), pO = paw - s.Q * (rUp + 0.5 * Math.min(rO, 60)), pH = paw - s.Q * (rUp + rO + 0.5 * Math.min(rH, 60));
    const ka = DT / AIRWAY.tau;
    s.av += (tubeLaw(pV - pcV) - s.av) * ka; s.ao += (tubeLaw(Math.max(pO, -40) - pcO) - s.ao) * ka; s.ah += (tubeLaw(Math.max(pH, -40) - pcH) - s.ah) * ka;
    // --- gas exchange, transport delays, chemoreceptors
    gasStep(s.g, Math.max(0, s.Q), Math.max(s.vt, s.vtMax - s.vtMin), MECHANICS.FRC + s.V, DT);
    const sat = saturation(s.g.pao2 - GAS.AaDO2) * 100;
    if (s.i % (100 / RHZ) === 0) { s.ri = (s.ri + 1) % RING; s.rCO2[s.ri] = s.g.paco2; s.rSat[s.ri] = sat; }
    const back = (sec: number, r: number[]) => r[(s.ri - Math.min(RING - 1, Math.round(sec * RHZ)) + RING) % RING];
    s.pp += (back(p.delay, s.rCO2) - s.pp) * DT / NEURAL.tauP; s.pc += (back(p.delay + 3, s.rCO2) - s.pc) * DT / NEURAL.tauC; s.hyp += (back(p.delay, s.rSat) - s.hyp) * DT / 3;
    s.spo2 += (back(p.delay + 7, s.rSat) - s.spo2) * DT / 3.5; // finger probe: longer path plus averaging
    // --- heart rate: respiratory sinus arrhythmia, slow noise, apnoeic slowing, arousal response
    s.lf += (-s.lf / 9 + rng.normal() * 0.42 / Math.sqrt(DT) * 0.33) * DT;
    s.apneaT = Math.abs(s.Q) > 0.06 ? s.apneaT * (1 - DT / 1.5) : Math.min(60, s.apneaT + DT);
    const hrT = p.hr + st.hr + s.lf * 2.4 + 7 * clamp(s.V, -0.5, 1) - 0.16 * s.apneaT + 17 * s.ar + 0.35 * Math.max(0, 94 - s.hyp);
    s.hr += (hrT - s.hr) * DT / 1.4; s.beatPhase += s.hr / 60 * DT; let beat = 0; if (s.beatPhase >= 1) { s.beatPhase -= 1; beat = 1; }
    // --- compartments: isovolume shift between rib cage and abdomen grows with the pressure lost across the upper airway
    const pdx = Math.max(0, pm - pel) * rUA / rTot * smooth(7, 45, rUA), par = near ? 0.45 + 0.55 * near.paradox : 0.6;
    const iso = 0.030 * par * Math.min(pdx, 45);
    const o = this.out;
    // expired CO2 at the nose: alveolar plateau after dead space washout
    if (s.Q < -0.015) s.exhaled += -s.Q * DT; else if (s.Q > 0.02) s.exhaled = 0;
    s.co2n += ((s.Q < -0.015 ? s.g.paco2 * smooth(0.05, 0.19, s.exhaled) : 0) - s.co2n) * DT / (s.Q < -0.015 ? 0.12 : 0.25);
    o.drive = drive; o.pmus = pm; o.gg = s.gg; o.av = s.av * n2; o.ao = s.ao * n2 * (1 - 0.55 * p.tongue); o.ah = s.ah; o.rua = Math.min(rUA, 1000);
    // cardiogenic oscillation is visible in the flow of an open airway when the muscles are silent
    const cardio = 0.012 * Math.sin(2 * Math.PI * s.beatPhase) * clamp(1 - rUA / 60) * (pm < 0.2 ? 1 : 0.3);
    o.flow = s.Q + cardio; o.flowN = Qn + cardio * fN; o.flowO = Qo + cardio * (1 - fN); o.vol = s.V;
    o.rc = 0.42 * s.V - iso; o.ab = 0.58 * s.V + iso;
    o.ppl = MECHANICS.PPL0 - s.V / (MECHANICS.CL * p.compliance) - s.Q * (rTot) + paw * 0.35;
    if (rUA > 500) o.ppl = MECHANICS.PPL0 - s.V / (MECHANICS.CL * p.compliance) - Math.max(0, pm - pel);
    o.sao2 = sat; o.spo2 = Math.min(100, s.spo2); o.paco2 = s.g.paco2; o.pao2 = s.g.pao2; o.co2nose = s.co2n; o.hr = s.hr;
    o.snore = snoreDrive(s.Q, Math.min(s.av, s.ao, s.ah)); o.arousal = s.ar; o.lat = near ? near.lat : 0.35; o.beat = beat;
    s.rng = rng.s; s.i++;
  }
}
export function allocTrace(n: number, fs: number, t0 = 0): Trace {
  const o = { fs, n, t0 } as Trace; for (const c of CHANNELS) o[c] = new Float32Array(n); return o;
}
export interface SimResult { trace: Trace; beats: number[]; sch: Schedule; params: Params }
/** Run a schedule from t=0 (or a saved state) and record at fs Hz. */
/** Settle to the steady state of these parameters before t=0, so a recording never opens on a start-up transient. */
export function settled(p: Params, sch: Schedule, seconds = 150): EngineState {
  const quiet: Schedule = { ...sch, events: [], stages: [{ t: 0, stage: sch.stages[0].stage }], postures: [{ t: 0, posture: sch.postures[0].posture }] };
  const e = new Engine(p, quiet, initState(sch.seed ^ 0x5bd1e995, p)); for (let i = 0; i < seconds / DT; i++) e.step(); e.s.i = 0; return e.s;
}
export function simulate(p: Params, sch: Schedule, fs = 25, from?: EngineState, until?: number): SimResult {
  const eng = new Engine(p, sch, from ?? settled(p, sch)), i0 = eng.s.i, end = Math.round((until ?? sch.duration) / DT), dec = Math.round(1 / DT / fs);
  const n = Math.floor((end - i0) / dec), tr = allocTrace(n, fs, i0 * DT), beats: number[] = [];
  for (let k = 0; k < n; k++) {
    let sn = 0;
    for (let j = 0; j < dec; j++) { eng.step(); if (eng.out.beat) beats.push((eng.s.i - 1) * DT); sn = Math.max(sn, eng.out.snore); }
    for (const c of CHANNELS) tr[c][k] = eng.out[c]; tr.snore[k] = sn;
  }
  return { trace: tr, beats, sch, params: p };
}
/** Linear interpolation of a channel at absolute time t. */
export function sample(tr: Trace, c: Channel, t: number): number {
  const x = (t - tr.t0) * tr.fs, i = Math.floor(x); if (i < 0) return tr[c][0]; if (i >= tr.n - 1) return tr[c][tr.n - 1];
  const f = x - i; return tr[c][i] * (1 - f) + tr[c][i + 1] * f;
}
