/** First-order and resonant filters used by the sensor models. */
export function lowpass(x: Float32Array, fs: number, tau: number, init?: number): Float32Array { const y = new Float32Array(x.length), a = 1 - Math.exp(-1 / (fs * tau)); let s = init ?? x[0]; for (let i = 0; i < x.length; i++) { s += a * (x[i] - s); y[i] = s; } return y; }
export function highpass(x: Float32Array, fs: number, tau: number): Float32Array { const l = lowpass(x, fs, tau), y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = x[i] - l[i]; return y; }
/** Peak-to-trough excursion in a centred window, evaluated on a coarse grid and interpolated. */
export function envelope(x: Float32Array, fs: number, win = 5): Float32Array {
  const n = x.length, y = new Float32Array(n), h = Math.round(win * fs / 2), st = Math.max(1, Math.round(fs / 5)); let prev = 0, pi = 0;
  for (let c = 0; ; c += st) { const i = Math.min(n - 1, c), a = Math.max(0, i - h), b = Math.min(n, i + h); let lo = Infinity, hi = -Infinity; for (let k = a; k < b; k += Math.max(1, st >> 1)) { if (x[k] < lo) lo = x[k]; if (x[k] > hi) hi = x[k]; } const e = hi - lo; if (c === 0) prev = e; for (let k = pi; k <= i; k++) y[k] = prev + (e - prev) * (i === pi ? 1 : (k - pi) / (i - pi)); prev = e; pi = i; if (i === n - 1) break; }
  return y;
}
export function median(a: number[]): number { if (!a.length) return NaN; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
export function quantile(a: Float32Array | number[], q: number): number { const b = Float32Array.from(a as number[]).filter(Number.isFinite).sort(); return b.length ? b[Math.min(b.length - 1, Math.floor(q * b.length))] : NaN; }
export function pearson(a: ArrayLike<number>, b: ArrayLike<number>): number { const n = Math.min(a.length, b.length); let sa = 0, sb = 0; for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; } sa /= n; sb /= n; let c = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { const x = a[i] - sa, y = b[i] - sb; c += x * y; va += x * x; vb += y * y; } return c / Math.sqrt(va * vb || 1); }
