/** Observation models: latent trace in, sensor signals out. Each carries the sensor's own physics, noise, delay and failure modes. */
import { Rng, clamp, smooth } from '../core/rng';
import type { SimResult, Trace } from '../physiology/engine';
import type { Stage } from '../physiology/types';
import { highpass, lowpass } from './filters';
import { thermalNodes } from './thermalNode';
export type SignalId = 'nasalFlow' | 'oralFlow' | 'flow' | 'nasalPressure' | 'thermistor' | 'thorax' | 'abdomen' | 'emgdi' | 'volume' | 'ppl' | 'spo2' | 'co2' | 'hr' | 'ecg' | 'ppg' | 'eeg' | 'sound' | 'thermalCam' | 'depth' | 'radar' | 'rgb';
export type FailureKind = 'dropout' | 'motion' | 'displaced';
export interface Failure { sensor: SignalId | 'all'; kind: FailureKind; start: number; end: number }
export interface SensorConfig { seed: number; ambient: number; failures: Failure[]; noise: number; thermalContrast: number }
export const SENSOR_DEFAULTS: SensorConfig = { seed: 11, ambient: 23, failures: [], noise: 1, thermalContrast: 1 };
export type Signals = Record<SignalId, Float32Array> & { fs: number; n: number; t0: number; valid: Partial<Record<SignalId, Uint8Array>> };

const G = (x: number, m: number, s: number) => Math.exp(-((x - m) ** 2) / (2 * s * s));
/** Lead II-like beat morphology on phase 0..1. */
export const ecgBeat = (p: number) => 0.12 * G(p, 0.17, 0.022) - 0.10 * G(p, 0.262, 0.0085) + 1.05 * G(p, 0.285, 0.0095) - 0.22 * G(p, 0.310, 0.0095) + 0.27 * G(p, 0.52, 0.045);
/** Finger pulse: systolic wave, dicrotic notch, diastolic runoff; arrives about 0.22 s after the R wave. */
export const ppgBeat = (p: number) => G(p, 0.42, 0.065) + 0.42 * G(p, 0.64, 0.085) + 0.12 * G(p, 0.80, 0.09);
export function beatPhase(beats: number[], t: number, hint = { i: 0 }): number {
  let i = hint.i; while (i < beats.length - 1 && beats[i + 1] <= t) i++; while (i > 0 && beats[i] > t) i--; hint.i = i; if (!beats.length) return 0; const a = beats[i], b = beats[i + 1] ?? a + 0.95; return t < a ? 0 : clamp((t - a) / (b - a), 0, 0.9999);
}
export function stageAt(sch: SimResult['sch'], t: number): Stage { let s = sch.stages[0].stage; for (const x of sch.stages) { if (x.t <= t) s = x.stage; else break; } return s; }

/** Synthetic scalp EEG from stage-dependent band mixtures, with spindles, slow waves and arousal bursts. */
export function eegSample(st: Stage, t: number, ar: number, r: Rng, m: { a: number; b: number; d: number; k: number }): number {
  const osc = (f: number, ph: number) => Math.sin(2 * Math.PI * f * t + ph + 1.7 * Math.sin(0.37 * t * f * 0.4 + ph)); m.a += (r.normal() - m.a) * 0.25; m.d += (r.normal() - m.d) * 0.03;
  const spin = Math.max(0, Math.sin(2 * Math.PI * t / 7.3 + 1.1 * Math.sin(t / 11))) ** 24; let x = 0;
  if (st === 'W') x = 16 * osc(9.8, 0) * (0.6 + 0.4 * Math.sin(t * 0.9)) + 9 * m.a; else if (st === 'N1') x = 9 * osc(5.2, 1) + 7 * osc(6.7, 2) * Math.sin(t * 0.6) + 8 * m.a; else if (st === 'N2') x = 9 * osc(4.6, 1) + 26 * spin * osc(13.4, 0) + 60 * m.d + 7 * m.a; else if (st === 'N3') x = 42 * osc(1.05, 0) + 24 * osc(1.7, 2) + 40 * m.d + 5 * m.a; else x = 9 * osc(5.8, 1) * Math.sin(t * 0.8) + 9 * m.a + 14 * m.d;
  return x * (1 - 0.6 * clamp(ar)) + clamp(ar) * (17 * osc(10.4, 0) + 13 * osc(17.3, 1) + 16 * m.a);
}
export function sense(res: SimResult, cfg: SensorConfig = SENSOR_DEFAULTS): Signals {
  const tr = res.trace, n = tr.n, fs = tr.fs, rng = new Rng(cfg.seed * 2654435 + 91), o = { fs, n, t0: tr.t0, valid: {} } as Signals, nz = cfg.noise, mk = () => new Float32Array(n);
  const tn = thermalNodes(tr, { ambient: cfg.ambient });
  o.nasalFlow = tr.flowN; o.oralFlow = tr.flowO; o.flow = tr.flow; o.volume = tr.vol; o.ppl = tr.ppl; o.hr = tr.hr;
  // Nasal pressure: square law in flow, only sees the nose, picks up snoring vibration
  const np = mk(), sound = mk(), emg = mk(); let slow = 0;
  for (let i = 0; i < n; i++) { const q = tr.flowN[i], t = tr.t0 + i / fs, vib = tr.snore[i]; np[i] = Math.sign(q) * q * q * 6.4 + vib * 0.09 * Math.sin(2 * Math.PI * 9.1 * t) + 0.010 * nz * rng.normal(); const br = 0.05 * Math.abs(tr.flow[i]) / 0.4; sound[i] = (vib * (0.55 + 0.25 * Math.sin(2 * Math.PI * 7.7 * t)) + br) * rng.normal() + 0.008 * nz * rng.normal(); emg[i] = (tr.pmus[i] / 10) * (0.55 + 0.3 * Math.abs(rng.normal())) + 0.012 * Math.abs(rng.normal()); }
  o.nasalPressure = np; o.sound = sound; o.emgdi = emg;
  // Thermistor: mean of nasal and oral air temperature change, slow and saturating. Detects flow, does not measure it.
  const th = mk(); for (let i = 0; i < n; i++) { const e = -Math.tanh((tr.flowN[i] + tr.flowO[i]) / 0.16); th[i] = e + 0.03 * nz * rng.normal(); } o.thermistor = lowpass(th, fs, 0.42);
  // Inductance belts: compartment volume with gain error and slow drift
  const gT = rng.range(0.88, 1.12), gA = rng.range(0.88, 1.12), tx = mk(), ab = mk(); let dT = 0, dA = 0; for (let i = 0; i < n; i++) { dT += (-dT / 40 + 0.012 * rng.normal()) / fs; dA += (-dA / 40 + 0.012 * rng.normal()) / fs; tx[i] = gT * tr.rc[i] + dT + 0.004 * nz * rng.normal(); ab[i] = gA * tr.ab[i] + dA + 0.004 * nz * rng.normal(); } o.thorax = tx; o.abdomen = ab;
  // Oximeter reports whole-percent steps at 1 Hz after its own averaging
  const sp = mk(); let hold = 0; for (let i = 0; i < n; i++) { if (i % fs === 0) hold = Math.min(100, Math.round((tr.spo2[i] + 0.12 * nz * rng.normal()) * 2) / 2); sp[i] = hold; } o.spo2 = sp;
  o.co2 = tr.co2nose.slice();
  // Cardiac channels share one beat train
  const ecg = mk(), ppg = mk(), eeg = mk(), h = { i: 0 }, m = { a: 0, b: 0, d: 0, k: 0 }; for (let i = 0; i < n; i++) { const t = tr.t0 + i / fs, p = beatPhase(res.beats, t, h); ecg[i] = ecgBeat(p) * (1 + 0.06 * tr.vol[i]) + 0.03 * tr.vol[i] + 0.012 * nz * rng.normal(); const vaso = 1 - 0.55 * clamp(tr.arousal[i] * 0.8); ppg[i] = vaso * ppgBeat(p) - 0.10 * tr.vol[i] + 0.012 * nz * rng.normal(); eeg[i] = eegSample(stageAt(res.sch, t), t, tr.arousal[i], rng, m); } o.ecg = ecg; o.ppg = ppg; o.eeg = eeg;
  // Contactless channels. Thermal: area-weighted nostril region temperature (see thermal.ts for the imaging model)
  const tc = mk(); for (let i = 0; i < n; i++) tc[i] = (0.34 * (tn.nostril[i] - tn.ref.nostril) + 0.30 * (tn.lip[i] - tn.ref.lip)) * cfg.thermalContrast + 0.022 * nz * rng.normal(); o.thermalCam = tc;
  const dp = mk(), rd = mk(), rg = mk(); for (let i = 0; i < n; i++) { dp[i] = 22 * tr.rc[i] + 30 * tr.ab[i] + 0.55 * nz * rng.normal(); rd[i] = 24 * tr.rc[i] + 27 * tr.ab[i] + 0.18 * Math.sin(2 * Math.PI * beatPhase(res.beats, tr.t0 + i / fs, h)) + 0.12 * nz * rng.normal(); rg[i] = 0.9 * tr.rc[i] + 1.25 * tr.ab[i] + 0.10 * nz * rng.normal(); } o.depth = lowpass(dp, fs, 0.12); o.radar = rd; o.rgb = lowpass(rg, fs, 0.15);
  for (const f of cfg.failures) applyFailure(o, f, rng); return o;
}
const FAILABLE: SignalId[] = ['nasalPressure', 'thermistor', 'thorax', 'abdomen', 'spo2', 'ecg', 'ppg', 'eeg', 'sound', 'thermalCam', 'depth', 'radar', 'rgb', 'co2'];
export function applyFailure(o: Signals, f: Failure, rng: Rng) {
  for (const id of f.sensor === 'all' ? FAILABLE : [f.sensor]) {
    if (!FAILABLE.includes(id)) continue; const x = (o[id] = o[id].slice()), v = (o.valid[id] ??= new Uint8Array(o.n).fill(1)), a = Math.max(0, Math.round((f.start - o.t0) * o.fs)), b = Math.min(o.n, Math.round((f.end - o.t0) * o.fs)); if (b <= a) continue; let mx = 0; for (let i = 0; i < o.n; i += 5) mx = Math.max(mx, Math.abs(x[i])); let w = 0;
    for (let i = a; i < b; i++) { v[i] = 0; if (f.kind === 'dropout') x[i] = id === 'spo2' ? NaN : id === 'thermalCam' ? 0 : 0.002 * mx * rng.normal(); else if (f.kind === 'displaced') x[i] = x[i] * 0.07 + 0.01 * mx * rng.normal(); else { w += (rng.normal() * 0.7 - w * 0.08); if (id === 'spo2') x[i] -= Math.abs(w) * 1.5; else x[i] += w * 0.45 * mx; } }
  }
}
/** High-rate ECG or PPG for drawing or export, from the same beat train. */
export function cardiacAt(kind: 'ecg' | 'ppg', beats: number[], t: number, h: { i: number }) { const p = beatPhase(beats, t, h); return kind === 'ecg' ? ecgBeat(p) : ppgBeat(p); }
