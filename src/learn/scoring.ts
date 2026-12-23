/**
 * Educational event scorer. Thresholds follow the published adult rules in simplified form:
 *   apnea: airflow (thermal channel) falls by at least 90% for at least 10 s; type by inspiratory effort
 *   hypopnea: nasal pressure falls by at least 30% for at least 10 s with a 3% desaturation or an arousal
 * It is a teaching aid that reads synthetic signals. It is not a validated scoring system.
 */
import { envelope, highpass, quantile } from '../sensors/filters';
import type { Signals, SignalId } from '../sensors/psg';
export type ScoredType = 'obstructive-apnea' | 'central-apnea' | 'mixed-apnea' | 'apnea-unclassified' | 'hypopnea';
export interface Scored { type: ScoredType; start: number; end: number; desat: number; effort: [number, number] }
export const RULES = { apneaDrop: 0.9, hypopneaDrop: 0.3, minDur: 10, desat: 3, version: 'AASM Manual v3 (2023), adult, simplified; hypopnea with 3% desaturation or arousal' };
/** Relative amplitude of a breathing channel against a trailing baseline (robust upper quantile of the last 2 min). */
export function relativeAmplitude(x: Float32Array, fs: number, win = 4.6): Float32Array {
  const e = envelope(x, fs, win), n = e.length, r = new Float32Array(n), st = Math.round(fs * 2), H = Math.round(fs * 120); let b = quantile(e.subarray(0, Math.min(n, Math.round(fs * 60))), 0.6), pb = b;
  for (let c = 0; c < n; c += st) { const lo = Math.max(0, c - H); if (c > fs * 40) { const s: number[] = []; for (let k = lo; k < c; k += Math.round(fs / 2)) s.push(e[k]); b = quantile(s, 0.40); } b = Math.max(b, pb * 0.6); for (let k = c; k < Math.min(n, c + st); k++) r[k] = e[k] / (pb + (b - pb) * (k - c) / st || 1e-9); pb = b; } return r;
}
function runs(mask: (i: number) => boolean, n: number, fs: number, min: number, join: number): [number, number][] { const o: [number, number][] = []; let s = -1; for (let i = 0; i <= n; i++) { const m = i < n && mask(i); if (m && s < 0) s = i; if (!m && s >= 0) { const l = o[o.length - 1]; if (l && s - l[1] < join * fs) l[1] = i; else o.push([s, i]); s = -1; } } return o.filter(r => (r[1] - r[0]) / fs >= min); }
export interface ScoreInputs { apnea?: SignalId; hypopnea?: SignalId; effort: SignalId[]; useSpo2: boolean; arousal?: Float32Array }
export const PSG_INPUTS: ScoreInputs = { apnea: 'thermistor', hypopnea: 'nasalPressure', effort: ['thorax', 'abdomen'], useSpo2: true };
export function effortEnvelope(s: Signals, ids: SignalId[]): Float32Array | undefined {
  if (!ids.length) return; let out: Float32Array | undefined; for (const id of ids) { const r = relativeAmplitude(highpass(s[id], s.fs, 4), s.fs, 3.2); out = out ? out.map((v, i) => Math.max(v, r[i])) : r; } return out;
}
export function score(s: Signals, inp: ScoreInputs = PSG_INPUTS): Scored[] {
  const { fs, n } = s, W = 4.6, trim = W * 0.42; const A = inp.apnea && relativeAmplitude(s[inp.apnea], fs, W), H = inp.hypopnea && relativeAmplitude(s[inp.hypopnea], fs, W), E = effortEnvelope(s, inp.effort), out: Scored[] = [];
  const ap = A ? runs(i => A[i] < 1 - RULES.apneaDrop + 0.035, n, fs, Math.max(1, RULES.minDur - 2 * trim), 1.2).map(([a, b]) => [Math.max(0, a - trim * fs), Math.min(n, b + trim * fs)] as [number, number]) : [];
  const desat = (a: number, b: number) => { if (!inp.useSpo2) return 0; let base = 0, lo = 101; for (let i = Math.max(0, Math.round(a - 5 * fs)); i < a + 8 * fs && i < n; i += fs) if (s.spo2[i] > base) base = s.spo2[i]; for (let i = Math.round(a); i < Math.min(n, b + 30 * fs); i += fs) { const v = s.spo2[i]; if (v < lo) lo = v; } return base && lo < 101 ? base - lo : 0; };
  const eff = (a: number, b: number): [number, number] => { if (!E) return [NaN, NaN]; const m = (a + b) / 2, q = (x: number, y: number) => { let c = 0, k = 0; for (let i = Math.round(x); i < y; i += 2) { c += E[i]; k++; } return c / Math.max(1, k); }; const g = 3.2 * fs, D = b - a; const lo = (x: number, y: number) => { const v: number[] = []; for (let i = Math.round(x); i < y; i++) v.push(E[i]); return v.length ? quantile(v, 0.35) : 0; }; return [lo(a + g, Math.max(a + g + 2 * fs, a + 0.46 * D)), q(m, Math.max(m + 1, b - 2 * fs))]; };
  for (const [a, b] of ap) { const f = eff(a, b); let type: ScoredType = 'apnea-unclassified'; if (E) { const T = 0.24; type = f[0] < T && f[1] < T ? 'central-apnea' : f[0] < T && f[1] >= T ? 'mixed-apnea' : 'obstructive-apnea'; } out.push({ type, start: s.t0 + a / fs, end: s.t0 + b / fs, desat: desat(a, b), effort: f }); }
  if (H) for (const [a, b] of runs(i => H[i] < 1 - RULES.hypopneaDrop - 0.08, n, fs, RULES.minDur - 1.5, 1.5)) { if (ap.some(([x, y]) => x < b + 2 * fs && y > a - 2 * fs)) continue; const d = desat(a, b); let ar = false; if (inp.arousal) for (let i = Math.round(b - 3 * fs); i < Math.min(n, b + 5 * fs); i++) if (inp.arousal[i] > 0.25) { ar = true; break; } if (d >= RULES.desat || ar) out.push({ type: 'hypopnea', start: s.t0 + a / fs, end: s.t0 + b / fs, desat: d, effort: eff(a, b) }); }
  return out.sort((x, y) => x.start - y.start);
}
/** Events per hour of sleep. The denominator is sleep time, never recording time. */
export function ahi(events: { type: string }[], sleepSeconds: number): number { return sleepSeconds > 0 ? events.length / (sleepSeconds / 3600) : 0; }
