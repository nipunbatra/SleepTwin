/**
 * Geometry of the pharyngeal lumen and its deformation field.
 * The engine gives open-area ratios at three levels. This module turns them into wall displacements as a
 * function of height z, shared by the lumen mesh (CPU), all neighbouring tissues (GPU) and the cross-sections.
 */
import { clamp, smooth, lerp } from '../core/rng';
export interface LumenData { ant: number[][]; pos: number[][]; hz: number[]; hw: number[] }
export const NZ = 32, Z0 = 1.448, Z1 = 1.603; // sampling range of the displacement tables, m
export const LEVEL_Z = { v: 1.5380, o: 1.5150, h: 1.4990 };
export interface AirwayShape { av: number; ao: number; ah: number; lat: number; tongue: number; palate: number; advance: number }
export const OPEN: AirwayShape = { av: 1, ao: 1, ah: 1, lat: 0.35, tongue: 0, palate: 0, advance: 0 };

const win = (z: number, lo: number, hi: number, e: number) => smooth(lo - e, lo + e, z) * (1 - smooth(hi - e, hi + e, z));
export const levelWeight = {
  v: (z: number) => win(z, 1.5225, 1.5575, 0.0065),
  o: (z: number) => win(z, 1.5065, 1.5225, 0.0045),
  h: (z: number) => win(z, 1.4870, 1.5065, 0.0045),
};
export class Lumen {
  private za: number[]; private ya: number[]; private zp: number[]; private yp: number[];
  constructor(public d: LumenData) {
    this.za = d.ant.map(p => p[1]); this.ya = d.ant.map(p => p[0]); this.zp = d.pos.map(p => p[1]); this.yp = d.pos.map(p => p[0]);
  }
  /** Interpolate a table whose x decreases (z runs cranial to caudal), with Catmull-Rom smoothing. */
  private f(xs: number[], ys: number[], z: number): number {
    if (z >= xs[0]) return ys[0]; const n = xs.length; if (z <= xs[n - 1]) return ys[n - 1];
    let i = 0; while (xs[i + 1] > z) i++; const t = (xs[i] - z) / (xs[i] - xs[i + 1]);
    const a = ys[Math.max(0, i - 1)], b = ys[i], c = ys[i + 1], e = ys[Math.min(n - 1, i + 2)];
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - e + t * (3 * (b - c) + e - a)));
  }
  ant(z: number) { return this.f(this.za, this.ya, z); }
  pos(z: number) { return this.f(this.zp, this.yp, z); }
  half(z: number) { return this.f(this.d.hz, this.d.hw, z); }
  /** Wall factors at height z: `ap` scales the front-to-back gap, `lat` scales the width. Their product is the area ratio. */
  factors(z: number, s: AirwayShape) {
    const r = clamp(1 - levelWeight.v(z) * (1 - s.av) - levelWeight.o(z) * (1 - s.ao) - levelWeight.h(z) * (1 - s.ah), 0, 1.6);
    const rr = Math.max(r, 0.0035), lam = s.lat;
    const open = 1 + 0.34 * s.advance * (levelWeight.v(z) * 0.7 + levelWeight.o(z) + levelWeight.h(z) * 0.6);
    return { ap: Math.pow(rr, 1 - lam) * open, lat: Math.pow(rr, lam) * (1 + 0.08 * s.advance), r };
  }
  /** Anterior wall displacement (towards the posterior wall, +y), m. */
  dAnt(z: number, s: AirwayShape) { const g = this.pos(z) - this.ant(z); return g * (1 - this.factors(z, s).ap); }
  dTongue(z: number, s: AirwayShape) {
    if (z < 1.5235) return this.dAnt(z, s) * lerp(0.8, 1, smooth(1.497, 1.512, z));
    // Above the retroglossal level the tongue follows its own base, not the palate.
    const base = this.dAnt(1.516, s); return Math.min(base * (1 - 0.75 * smooth(1.5235, 1.552, z)), this.pos(z) - this.ant(z) + 0.0006);
  }
  dVelum(z: number, s: AirwayShape) { return Math.min(this.pos(z) - this.ant(z), Math.max(this.dAnt(z, s), this.dTongue(z, s) * 0.85 * (1 - smooth(1.535, 1.55, z)))); }
  /** Fill uniform tables: A = (dAnt|velum, dTongue, lateral factor, 0); G = (ya, yp, half width, 0). */
  tables(s: AirwayShape, A: Float32Array, G?: Float32Array) {
    for (let i = 0; i < NZ; i++) {
      const z = Z0 + (Z1 - Z0) * i / (NZ - 1), f = this.factors(z, s);
      A[i * 4] = z > 1.519 ? this.dVelum(z, s) : this.dAnt(z, s); A[i * 4 + 1] = this.dTongue(z, s); A[i * 4 + 2] = f.lat; A[i * 4 + 3] = f.r;
      if (G) { G[i * 4] = this.ant(z); G[i * 4 + 1] = this.pos(z); G[i * 4 + 2] = this.half(z); G[i * 4 + 3] = 0; }
    }
  }
  /** Lumen outline at height z as [x, y] points in metres, closed implicitly. Includes surface relief. */
  section(z: number, s: AirwayShape, n = 56, out?: Float32Array, o = 0): Float32Array {
    const r = out ?? new Float32Array(n * 2), ya0 = this.ant(z), yp = this.pos(z), hw0 = this.half(z), f = this.factors(z, s);
    const ya = ya0 + (z > 1.519 ? this.dVelum(z, s) : this.dAnt(z, s)), hw = hw0 * f.lat, c = (ya + yp) / 2, h = Math.max(1e-5, (yp - ya) / 2);
    const uv = Math.exp(-(((z - 1.5225) / 0.0048) ** 2)), ton = Math.exp(-(((z - 1.5285) / 0.0085) ** 2)), ph = levelWeight.v(z) + levelWeight.o(z) + levelWeight.h(z);
    const larynx = 1 - smooth(1.4765, 1.486, z);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), e = lerp(0.86, 1, larynx);
      let x = hw * Math.sign(ca) * Math.pow(Math.abs(ca), e), y = h * Math.sign(sa) * Math.pow(Math.abs(sa), e); // sa>0 is posterior
      const front = Math.max(0, -sa), side = Math.abs(ca);
      y += front * uv * 0.0024 * Math.exp(-((x / 0.0034) ** 2)) * f.ap;               // uvula
      x -= Math.sign(ca) * ton * 0.0021 * Math.pow(side, 3) * f.lat;                    // tonsils
      y -= front * 0.0022 * smooth(1.5135, 1.508, z) * smooth(1.492, 1.499, z) * smooth(0.004, 0.009, Math.abs(x)) * f.ap; // pharyngo-epiglottic recess
      x *= 1 - 0.03 * ph * Math.sin(3 * a) ** 2;
      r[o + i * 2] = x; r[o + i * 2 + 1] = c + y;
    }
    return r;
  }
  area(z: number, s: AirwayShape): number { const p = this.section(z, s); let A = 0; const n = p.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; A += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; } return Math.abs(A) / 2 * 1e4; }
}
