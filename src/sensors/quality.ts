import { highpass, lowpass, pearson, quantile, envelope } from './filters';
/** Agreement between an extracted temperature signal and true airflow in the breathing band, allowing for lag and sign. */
export function bandCorr(sig: Float32Array, fN: Float32Array, fO: Float32Array, fs: number): { r: number; swing: number; snr: number } {
  const a = lowpass(highpass(sig, fs, 2.2), fs, 0.15), v = new Float32Array(sig.length); let s = 0; for (let i = 0; i < v.length; i++) { s += ((fN[i] + fO[i]) - s) / fs / 0.6; v[i] = s; } const b = highpass(v, fs, 2.2); let best = 0; const sa: number[] = []; for (let i = fs * 10; i < a.length - fs * 3; i += 2) sa.push(a[i]);
  for (let L = -Math.round(0.4 * fs); L <= 2.2 * fs; L += 2) { const sb: number[] = []; for (let i = fs * 10; i < a.length - fs * 3; i += 2) sb.push(-b[i - L]); best = Math.max(best, pearson(sa, sb)); }
  const e = envelope(a, fs, 5), sw = quantile(e, 0.6); const d = new Float32Array(sig.length - 1); for (let i = 0; i < d.length; i++) d[i] = Math.abs(sig[i + 1] - sig[i]); const noise = quantile(d, 0.5) / 0.954; return { r: best, swing: sw, snr: sw / Math.max(1e-6, noise) };
}
