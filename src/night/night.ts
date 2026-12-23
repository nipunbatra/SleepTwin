/** Reproducible synthetic nights: hypnogram, posture, respiratory events, sensor failures; then a full-length engine run. */
import { Rng, clamp } from '../core/rng';
import { CHANNELS, cloneState, Engine, EngineState, DT, SimResult, allocTrace, settled } from '../physiology/engine';
import { DEFAULTS, EventType, Mechanism, Params, Posture, RespEvent, Schedule, Stage } from '../physiology/types';
import { makeEvent } from '../physiology/scenarios';
import type { Failure } from '../sensors/psg';
export interface NightProfile { id: string; name: string; text: string; rate: number; mix: Partial<Record<EventType, number>>; supine: number; rem: number; n3: number; params?: Partial<Params> }
/** rate: events per hour in supine N2. supine, rem, n3: multipliers. People differ, so these are per-profile, not universal. */
export const PROFILES: NightProfile[] = [
  { id: 'healthy', name: 'Few events', text: 'Occasional events of the kind seen in many healthy sleepers.', rate: 3, mix: { 'obstructive-hypopnea': 4, 'central-apnea': 1, snoring: 2 }, supine: 1.5, rem: 1.2, n3: 0.5 },
  { id: 'positional', name: 'Obstructive, positional', text: 'Events cluster when lying on the back.', rate: 34, mix: { 'obstructive-apnea': 5, 'obstructive-hypopnea': 5, 'mixed-apnea': 0.5, snoring: 2 }, supine: 5, rem: 1.2, n3: 0.5 },
  { id: 'rem', name: 'Obstructive, REM-related', text: 'Events cluster in REM sleep, when dilator muscle tone is lowest.', rate: 9, mix: { 'obstructive-apnea': 4, 'obstructive-hypopnea': 7, snoring: 3 }, supine: 1.3, rem: 5, n3: 0.3 },
  { id: 'severe', name: 'Obstructive, frequent', text: 'Frequent events in most stages and positions.', rate: 44, mix: { 'obstructive-apnea': 8, 'obstructive-hypopnea': 4, 'mixed-apnea': 1.5, 'central-apnea': 0.4 }, supine: 1.3, rem: 1.15, n3: 0.6 },
  { id: 'central', name: 'Predominantly central', text: 'Central events, mostly in lighter non-REM sleep. REM sleep is relatively spared.', rate: 28, mix: { 'central-apnea': 8, 'central-hypopnea': 4, 'mixed-apnea': 1.5, 'obstructive-hypopnea': 0.8 }, supine: 1.2, rem: 0.3, n3: 0.35 },
  { id: 'mixed', name: 'Obstructive and central', text: 'A blend of mechanisms in one night.', rate: 30, mix: { 'obstructive-apnea': 4, 'central-apnea': 4, 'mixed-apnea': 3, 'obstructive-hypopnea': 3, 'central-hypopnea': 1.5 }, supine: 1.6, rem: 1, n3: 0.5 },
];
export interface Night { sch: Schedule; params: Params; failures: Failure[]; profile: NightProfile; seed: number }
export function planNight(profile: NightProfile, seed: number, hours = 7.5): Night {
  const r = new Rng(seed * 48611 + 17), D = hours * 3600, stages: Schedule['stages'] = [], post: Schedule['postures'] = []; let t = 0; const put = (s: Stage, m: number) => { if (t < D) { stages.push({ t, stage: s }); t += Math.max(1, m) * 60; } };
  put('W', r.range(6, 22)); let c = 0; while (t < D) { const f = Math.min(1, c / 4); put('N1', r.range(2, 6)); put('N2', r.range(12, 24) * (1 + 0.4 * f)); if (r.next() < 0.95 - 0.7 * f) put('N3', r.range(14, 36) * (1 - 0.8 * f)); put('N2', r.range(8, 20)); if (r.next() < 0.35) put('W', r.range(1, 5)); if (r.next() < 0.3) put('N1', r.range(1, 3)); put('R', (6 + 7.5 * c) * r.range(0.7, 1.25)); if (r.next() < 0.45) put('W', r.range(1, 7)); c++; }
  t = 0; let p: Posture = r.pick(['supine', 'left', 'right'] as const); while (t < D) { post.push({ t, posture: p }); t += r.range(22, 80) * 60; const o: Posture[] = p === 'supine' ? ['left', 'right'] : ['supine', 'supine', p === 'left' ? 'right' : 'left']; p = r.pick(o); }
  const ev: RespEvent[] = [], at = <T extends { t: number }>(a: T[], x: number) => { let q = a[0]; for (const y of a) { if (y.t <= x) q = y; else break; } return q; }; t = 60; let id = 0; const mechs: Mechanism[] = ['tongue', 'palate', 'lateral', 'multilevel', 'predisposed'], fav = r.pick(mechs);
  while (t < D - 90) {
    const st = at(stages, t).stage, po = at(post, t).posture; if (st === 'W') { t += 30; continue; } let rate = profile.rate * (st === 'R' ? profile.rem : st === 'N3' ? profile.n3 : st === 'N1' ? 1.1 : 1); rate *= po === 'supine' ? 1 : 1 / profile.supine; rate = Math.min(rate, 62);
    const wait = -Math.log(Math.max(1e-6, r.next())) * Math.max(4, 3600 / rate - 42); t += wait; const s2 = at(stages, t); if (t > D - 90) break; if (s2.stage === 'W' || at(stages, t + 45).stage === 'W') { t += 20; continue; }
    const type = r.weighted(profile.mix as Record<EventType, number>), dur = clamp(Math.exp(r.normal() * 0.34 + Math.log(type.includes('hypopnea') ? 23 : 21)) * (s2.stage === 'R' ? 1.25 : 1), 11, 48); const e = makeEvent(id++, type, t, dur, r, r.next() < 0.6 ? fav : r.pick(mechs)); ev.push(e); t = e.end + 18;
  }
  const failures: Failure[] = []; const sens = ['nasalPressure', 'thermistor', 'thorax', 'abdomen', 'spo2', 'thermalCam'] as const; const k = 3 + Math.floor(r.next() * 4); for (let i = 0; i < k; i++) { const s = r.range(600, D - 2400); failures.push({ sensor: r.pick(sens), kind: r.next() < 0.6 ? 'dropout' : 'displaced', start: s, end: s + r.range(4, 34) * 60 }); }
  for (const q of post.slice(1)) failures.push({ sensor: 'all', kind: 'motion', start: q.t - 4, end: q.t + r.range(6, 14) });
  return { sch: { duration: D, seed, events: ev, stages, postures: post }, params: { ...DEFAULTS, ...profile.params, hr: 58 + Math.round(r.range(0, 12)) }, failures, profile, seed };
}
export interface NightRun extends SimResult { snapshots: EngineState[]; snapEvery: number }
export const NIGHT_FS = 4;
/** Run the night in slices so the page stays responsive. Snapshots allow any moment to be re-simulated exactly. */
export async function runNight(nt: Night, onProgress?: (f: number) => void, yieldMs = 24): Promise<NightRun> {
  const eng = new Engine(nt.params, nt.sch, settled(nt.params, nt.sch)), dec = Math.round(1 / DT / NIGHT_FS), n = Math.floor(nt.sch.duration * NIGHT_FS), tr = allocTrace(n, NIGHT_FS), beats: number[] = [], snapEvery = 300, snaps: EngineState[] = []; let last = performance.now();
  for (let k = 0; k < n; k++) { if (k % (snapEvery * NIGHT_FS) === 0) snaps.push(cloneState(eng.s)); let sn = 0; for (let j = 0; j < dec; j++) { eng.step(); if (eng.out.beat) beats.push((eng.s.i - 1) * DT); if (eng.out.snore > sn) sn = eng.out.snore; } for (const c of CHANNELS) tr[c][k] = eng.out[c]; tr.snore[k] = sn; if ((k & 255) === 0 && performance.now() - last > yieldMs) { onProgress?.(k / n); await new Promise(r => setTimeout(r, 0)); last = performance.now(); } }
  onProgress?.(1); return { trace: tr, beats, sch: nt.sch, params: nt.params, snapshots: snaps, snapEvery };
}
/** Re-simulate a window at display rate from the nearest snapshot. Identical to the original run, sample for sample. */
export function zoom(run: NightRun, t0: number, t1: number, fs = 25): SimResult {
  const k = Math.max(0, Math.min(run.snapshots.length - 1, Math.floor(t0 / run.snapEvery))), eng = new Engine(run.params, run.sch, run.snapshots[k]); while (eng.s.i * DT < t0 - 1e-9) eng.step(); const s = cloneState(eng.s), dec = Math.round(1 / DT / fs), n = Math.floor((Math.min(t1, run.sch.duration) - s.i * DT) * fs), tr = allocTrace(n, fs, s.i * DT), beats: number[] = [];
  for (let i = 0; i < n; i++) { let sn = 0; for (let j = 0; j < dec; j++) { eng.step(); if (eng.out.beat) beats.push((eng.s.i - 1) * DT); sn = Math.max(sn, eng.out.snore); } for (const c of CHANNELS) tr[c][i] = eng.out[c]; tr.snore[i] = sn; } return { trace: tr, beats, sch: run.sch, params: run.params };
}
export function sleepSeconds(s: Schedule): number { let k = 0; s.stages.forEach((x, i) => { if (x.stage !== 'W') k += (s.stages[i + 1]?.t ?? s.duration) - x.t; }); return Math.min(k, s.duration); }
