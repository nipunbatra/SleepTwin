/**
 * Controlled sensing experiment: latent physiology z -> observations x -> inferred event y.
 * Every trial is a short simulated recording with randomised physiology and sensor noise. A shrinkage LDA is trained on
 * half of the trials and tested on the other half. The numbers describe this simulator, not clinical performance.
 */
import { Rng } from '../core/rng';
import { settled, simulate } from '../physiology/engine';
import { makeEvent } from '../physiology/scenarios';
import { DEFAULTS, EventType, MECH, Mechanism } from '../physiology/types';
import { highpass, quantile } from '../sensors/filters';
import { sense, SENSOR_DEFAULTS, Signals } from '../sensors/psg';
export const CLASSES = ['normal', 'obstructive', 'central', 'mixed', 'hypopnea'] as const; export type Cls = (typeof CLASSES)[number];
export const CLASS_LABEL: Record<Cls, string> = { normal: 'Normal', obstructive: 'Obstructive apnea', central: 'Central apnea', mixed: 'Mixed apnea', hypopnea: 'Hypopnea' };
export type SensorKey = 'thermalCam' | 'nasalPressure' | 'thermistor' | 'spo2' | 'thorax' | 'abdomen' | 'depth' | 'depth2' | 'flowmag' | 'sound';
export const SENSOR_LABEL: Record<SensorKey, string> = { thermalCam: 'Thermal camera, nostril region', nasalPressure: 'Nasal cannula', thermistor: 'Oronasal thermistor', spo2: 'Pulse oximeter', thorax: 'Thoracic belt', abdomen: 'Abdominal belt', depth: 'Torso motion, one averaged region', depth2: 'Torso motion, chest and abdomen apart', flowmag: 'Torso motion, optical-flow magnitude', sound: 'Microphone' };
export interface Trial { cls: Cls; f: Record<SensorKey, number[]> }
export interface BenchConfig { n: number; seed: number; paradox: [number, number]; motionNoise: number; thermalNoise: number; oralFraction: number; partialEffort: number }
export const BENCH_DEFAULTS: BenchConfig = { n: 300, seed: 3, paradox: [0, 1], motionNoise: 1, thermalNoise: 1, oralFraction: 0.12, partialEffort: 0 };
const FS = 10;
function rms(x: Float32Array, a: number, b: number) { let m = 0, k = 0; a = Math.max(0, Math.round(a)); b = Math.min(x.length, Math.round(b)); for (let i = a; i < b; i++) m += x[i]; m /= Math.max(1, b - a); for (let i = a; i < b; i++) k += (x[i] - m) ** 2; return Math.sqrt(k / Math.max(1, b - a)); }
/** Log amplitude in the first and second half of the event relative to the pre-event baseline. */
function amp(x: Float32Array, s: number, e: number): number[] { const h = highpass(x, FS, 2.5), b = Math.max(1e-6, rms(h, (s - 24) * FS, (s - 10) * FS)), m = (s + e) / 2; const l = (v: number) => Math.log(0.02 + v / b); return [l(rms(h, (s + 2.2) * FS, m * FS)), l(rms(h, m * FS, (e - 0.8) * FS))]; }
export function makeTrial(i: number, cfg: BenchConfig): Trial {
  const r = new Rng((cfg.seed * 7349 + i * 65537) >>> 0), cls = CLASSES[i % CLASSES.length], mech = r.pick(Object.keys(MECH) as Mechanism[]); const type: EventType | undefined = cls === 'normal' ? (r.next() < 0.3 ? 'snoring' : undefined) : cls === 'obstructive' ? 'obstructive-apnea' : cls === 'central' ? 'central-apnea' : cls === 'mixed' ? 'mixed-apnea' : r.next() < 0.7 ? 'obstructive-hypopnea' : 'central-hypopnea';
  const s = 34, d = r.range(13, 34), e = s + d, p = { ...DEFAULTS, rate: r.range(11, 18), hr: r.range(52, 78), compliance: r.range(0.75, 1.25), oral: r.next() < cfg.oralFraction ? r.range(0.5, 1) : 0, noise: r.range(0.8, 1.8) }; const ev = type ? [makeEvent(0, type, s, d, r, mech)] : []; for (const x of ev) x.paradox = r.range(...cfg.paradox);
  const sch = { duration: e + 38, seed: r.s, events: ev, stages: [{ t: 0, stage: r.pick(['N1', 'N2', 'N2', 'R'] as const) }], postures: [{ t: 0, posture: 'supine' as const }] }; const res = simulate(p, sch, FS, settled(p, sch, 45));
  const o: Signals = sense(res, { ...SENSOR_DEFAULTS, seed: r.s, ambient: r.range(18, 28), noise: 1 }), n = o.n, N = cfg.motionNoise, tc = o.thermalCam.slice(); for (let k = 0; k < n; k++) tc[k] += 0.05 * (cfg.thermalNoise) * r.normal(); const T = res.trace, one = new Float32Array(n), ch = new Float32Array(n), ab = new Float32Array(n), mg = new Float32Array(n);
  const wv = r.range(0.35, 0.65); for (let k = 0; k < n; k++) { const j = Math.max(0, k - 1), v1 = (T.rc[k] - T.rc[j]) * FS, v2 = (T.ab[k] - T.ab[j]) * FS; ch[k] = 34 * T.rc[k] + 0.4 * N * r.normal(); ab[k] = 34 * T.ab[k] + 0.4 * N * r.normal(); one[k] = 34 * (wv * T.rc[k] + (1 - wv) * T.ab[k]) + 0.4 * N * r.normal(); mg[k] = wv * Math.abs(v1) + (1 - wv) * Math.abs(v2) + 0.045 * N * Math.abs(r.normal()); }
  let base = 0, lo = 101; for (let k = Math.round((s - 5) * FS); k < (s + 6) * FS; k++) base = Math.max(base, o.spo2[k]); for (let k = Math.round(s * FS); k < Math.min(n, (e + 34) * FS); k++) lo = Math.min(lo, o.spo2[k]);
  const mean = (x: Float32Array, a: number, b: number) => { let q = 0, k = 0; for (let i2 = Math.round(a * FS); i2 < b * FS; i2++) { q += x[i2]; k++; } return q / k; }; const mb = Math.max(1e-6, mean(mg, s - 24, s - 10)), m2 = (s + e) / 2, lm = (v: number) => Math.log(0.02 + v / mb); const sd = o.sound.map(Math.abs) as Float32Array, sb = Math.max(1e-6, mean(sd, s - 24, s - 10));
  return { cls, f: { thermalCam: amp(tc, s, e), nasalPressure: amp(o.nasalPressure, s, e), thermistor: amp(o.thermistor, s, e), spo2: [base - lo], thorax: amp(o.thorax, s, e), abdomen: amp(o.abdomen, s, e), depth: amp(one, s, e), depth2: [...amp(ch, s, e), ...amp(ab, s, e)], flowmag: [lm(mean(mg, s + 2.2, m2)), lm(mean(mg, m2, e - 0.8))], sound: [Math.log(0.05 + mean(sd, s + 2, m2) / sb), Math.log(0.05 + mean(sd, m2, e - 0.8) / sb)] } };
}
function solve(A: number[][], b: number[]): number[] { const n = b.length, M = A.map((r, i) => [...r, b[i]]); for (let i = 0; i < n; i++) { let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j; [M[i], M[p]] = [M[p], M[i]]; const d = M[i][i] || 1e-12; for (let j = 0; j < n; j++) if (j !== i) { const f = M[j][i] / d; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; } } return M.map((r, i) => r[n] / (r[i] || 1e-12)); }
export interface BenchResult { sensors: SensorKey[]; confusion: number[][]; balanced: number; ovc: number; ovcCI: [number, number]; nTest: number }
/** Regularised quadratic-free classifier (shared covariance with shrinkage). `ovc` is accuracy on obstructive versus central apneas only. */
export function evaluate(trials: Trial[], sensors: SensorKey[]): BenchResult {
  const X = trials.map(t => sensors.flatMap(s => t.f[s])), y = trials.map(t => CLASSES.indexOf(t.cls)), C = CLASSES.length, D = X[0]?.length ?? 0, half = trials.map((_, i) => Math.floor(i / C) % 2 === 0); const conf = CLASSES.map(() => new Array(C).fill(0)); if (!D) return { sensors, confusion: conf, balanced: 1 / C, ovc: 0.5, ovcCI: [0.5, 0.5], nTest: 0 };
  let okO = 0, nO = 0; for (const fold of [true, false]) {
    const tr = X.map((_, i) => i).filter(i => half[i] === fold), te = X.map((_, i) => i).filter(i => half[i] !== fold), mu = CLASSES.map((_, c) => { const q = tr.filter(i => y[i] === c); return Array.from({ length: D }, (_, d) => q.reduce((a, i) => a + X[i][d], 0) / Math.max(1, q.length)); }); const S = Array.from({ length: D }, () => new Array(D).fill(0)); for (const i of tr) for (let a = 0; a < D; a++) for (let b = 0; b < D; b++) S[a][b] += (X[i][a] - mu[y[i]][a]) * (X[i][b] - mu[y[i]][b]) / tr.length; for (let a = 0; a < D; a++) for (let b = 0; b < D; b++) S[a][b] = a === b ? S[a][b] * 1.05 + 1e-3 : S[a][b] * 0.8;
    const W = mu.map(m => solve(S, m)), k = mu.map((m, c) => -0.5 * m.reduce((a, v, d) => a + v * W[c][d], 0)); const sc = (x: number[], c: number) => x.reduce((a, v, d) => a + v * W[c][d], k[c]);
    for (const i of te) { let b = 0; for (let c = 1; c < C; c++) if (sc(X[i], c) > sc(X[i], b)) b = c; conf[y[i]][b]++; if (y[i] === 1 || y[i] === 2) { nO++; if ((sc(X[i], 1) > sc(X[i], 2) ? 1 : 2) === y[i]) okO++; } }
  }
  const rec = conf.map((r, c) => r[c] / Math.max(1, r.reduce((a, b) => a + b, 0))), p = okO / Math.max(1, nO), z = 1.96, den = 1 + z * z / nO, mid = (p + z * z / (2 * nO)) / den, hw = z * Math.sqrt(p * (1 - p) / nO + z * z / (4 * nO * nO)) / den; return { sensors, confusion: conf, balanced: rec.reduce((a, b) => a + b, 0) / C, ovc: p, ovcCI: [Math.max(0, mid - hw), Math.min(1, mid + hw)], nTest: trials.length };
}
export const PRESETS: { name: string; s: SensorKey[] }[] = [
  { name: 'Pulse oximeter', s: ['spo2'] }, { name: 'Thermal nostril region', s: ['thermalCam'] }, { name: 'Nasal cannula', s: ['nasalPressure'] }, { name: 'Thermal nostril + oximeter', s: ['thermalCam', 'spo2'] }, { name: 'Thermal nostril + torso motion, one averaged region', s: ['thermalCam', 'depth'] }, { name: 'Thermal nostril + torso optical-flow magnitude', s: ['thermalCam', 'flowmag'] }, { name: 'Thermal nostril + chest and abdomen motion apart', s: ['thermalCam', 'depth2'] }, { name: 'Cannula + thermistor + both belts', s: ['nasalPressure', 'thermistor', 'thorax', 'abdomen'] },
];
