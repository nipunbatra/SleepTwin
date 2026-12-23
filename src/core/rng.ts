/** Mulberry32: tiny, seedable, and its whole state is one integer, so it can live inside a simulation snapshot. */
export class Rng {
  constructor(public s: number) { this.s = s >>> 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  /** Standard normal (Box-Muller, no cached second value so state stays a single integer). */
  normal(): number {
    const u = Math.max(1e-12, this.next());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.next());
  }
  pick<T>(a: readonly T[]): T { return a[Math.min(a.length - 1, Math.floor(this.next() * a.length))]; }
  weighted<T extends string>(w: Record<T, number>): T {
    const k = Object.keys(w) as T[]; let tot = 0; for (const x of k) tot += w[x];
    let r = this.next() * tot; for (const x of k) { r -= w[x]; if (r <= 0) return x; } return k[k.length - 1];
  }
  fork(tag: number): Rng { return new Rng((this.s ^ Math.imul(tag + 1, 0x9e3779b1)) >>> 0); }
}
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
