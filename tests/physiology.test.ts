import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { simulate, Trace, Channel } from '../src/physiology/engine';
import { AIRWAY } from '../src/physiology/airway';
import { MECHANICS } from '../src/physiology/mechanics';
import { saturation } from '../src/physiology/gas';
import { buildScenario, ScenarioId, SCENARIOS } from '../src/physiology/scenarios';
import { LEVEL_Z, Lumen, OPEN } from '../src/anatomy/airwayGeometry';
const run = (id: ScenarioId, o = {}) => { const b = buildScenario(id, o); return simulate(b.params, b.sch); };
const seg = (T: Trace, c: Channel, a: number, b: number) => T[c].subarray(Math.round(a * T.fs), Math.round(b * T.fs));
const max = (x: Float32Array) => x.reduce((a, b) => Math.max(a, b), -Infinity), min = (x: Float32Array) => x.reduce((a, b) => Math.min(a, b), Infinity), span = (x: Float32Array) => max(x) - min(x);
const vent = (T: Trace, a: number, b: number) => seg(T, 'flow', a, b).reduce((s, q) => s + Math.max(0, q) / T.fs, 0) / (b - a) * 60;

describe('normal breathing', () => {
  const { trace: T } = run('normal');
  it('has adult resting tidal volume, ventilation and blood gases', () => { const vt = span(seg(T, 'vol', 60, 75)); expect(vt).toBeGreaterThan(0.38); expect(vt).toBeLessThan(0.62); const ve = vent(T, 30, 150); expect(ve).toBeGreaterThan(5); expect(ve).toBeLessThan(8); expect(min(T.spo2)).toBeGreaterThan(95); expect(min(T.paco2)).toBeGreaterThan(37); expect(max(T.paco2)).toBeLessThan(46); });
  it('moves air only when pleural pressure swings', () => { expect(min(T.ppl)).toBeLessThan(-7); expect(max(T.ppl)).toBeGreaterThan(-6); });
  it('keeps rib cage plus abdomen equal to lung volume', () => { for (let i = 0; i < T.n; i += 7) expect(T.rc[i] + T.ab[i]).toBeCloseTo(T.vol[i], 5); });
});
describe('obstructive apnea', () => {
  const r = run('osa'), T = r.trace, e = r.sch.events[1];
  it('stops airflow while effort continues and grows', () => { expect(max(seg(T, 'flow', e.start + 1, e.end - 0.5))).toBeLessThan(0.03); const D = e.end - e.start, a = max(seg(T, 'pmus', e.start + 1, e.start + D / 3)), b = max(seg(T, 'pmus', e.end - D / 3, e.end)); expect(a).toBeGreaterThan(3); expect(b).toBeGreaterThan(a * 1.2); });
  it('does not inflate the lungs against a closed airway', () => { expect(span(seg(T, 'vol', e.start + 1.5, e.end - 0.5))).toBeLessThan(0.04); });
  it('makes intrathoracic pressure more negative than in normal breathing', () => { expect(min(seg(T, 'ppl', e.start + 2, e.end))).toBeLessThan(-13); });
  it('shows opposing chest and abdominal motion', () => { const a = seg(T, 'rc', e.start + 2, e.end - 1), b = seg(T, 'ab', e.start + 2, e.end - 1); let c = 0; const ma = a.reduce((x, y) => x + y) / a.length, mb = b.reduce((x, y) => x + y) / b.length; for (let i = 0; i < a.length; i++) c += (a[i] - ma) * (b[i] - mb); expect(c).toBeLessThan(0); expect(span(a)).toBeGreaterThan(0.05); });
  it('narrows before closing', () => { const pre = min(seg(T, 'av', e.start - 5, e.start - 2)); expect(pre).toBeLessThan(0.85); expect(pre).toBeGreaterThan(0.02); });
  it('recovers with larger breaths', () => { expect(max(seg(T, 'vol', e.end + 1, e.end + 14))).toBeGreaterThan(0.75); });
});
describe('central apnea', () => {
  const r = run('csa'), T = r.trace, e = r.sch.events[1];
  it('has no effort, no flow and an open airway', () => { expect(max(seg(T, 'pmus', e.start + 3, e.end - 0.5))).toBeLessThan(0.05); expect(max(seg(T, 'flow', e.start + 5, e.end - 0.5))).toBeLessThan(0.03); expect(min(seg(T, 'av', e.start + 2, e.end))).toBeGreaterThan(0.8); expect(span(seg(T, 'rc', e.start + 5, e.end - 0.5))).toBeLessThan(0.02); });
});
describe('distinctions between event types', () => {
  it('mixed apnea: effort absent, then present, without flow', () => { const r = run('mixed'), T = r.trace, e = r.sch.events[1], D = e.end - e.start; expect(max(seg(T, 'pmus', e.start + 3, e.start + 0.42 * D))).toBeLessThan(0.05); expect(max(seg(T, 'pmus', e.start + 0.6 * D, e.end))).toBeGreaterThan(3); expect(max(seg(T, 'flow', e.start + 3, e.end - 0.5))).toBeLessThan(0.05); });
  it.each(['ohyp', 'chyp'] as ScenarioId[])('%s: ventilation is reduced but not absent', id => { const r = run(id), T = r.trace, e = r.sch.events[1], v = vent(T, e.start + 2, e.end - 1) / vent(T, 0, 10); expect(v).toBeGreaterThan(0.12); expect(v).toBeLessThan(0.7); });
  it('snoring alone preserves most ventilation and saturation', () => { const r = run('snore'), T = r.trace, e = r.sch.events[1]; expect(max(seg(T, 'snore', e.start, e.end))).toBeGreaterThan(0.1); expect(vent(T, e.start, e.end) / vent(T, 0, 10)).toBeGreaterThan(0.8); expect(min(T.spo2)).toBeGreaterThan(94); });
  it('oxygen saturation falls after airflow stops, not with it', () => { for (const id of ['osa', 'csa'] as ScenarioId[]) { const r = run(id), T = r.trace, e = r.sch.events[0]; const at = (t: number) => T.spo2[Math.round(t * T.fs)]; expect(at(e.start + 8)).toBeGreaterThan(95); let k = 0, lo = 101; for (let i = Math.round(e.start * T.fs); i < (e.end + 35) * T.fs; i++) if (T.spo2[i] < lo) { lo = T.spo2[i]; k = i / T.fs; } expect(k).toBeGreaterThan(e.end); expect(lo).toBeLessThan(94); } });
  it('obstructive and central apneas of equal length desaturate similarly', () => { const a = min(run('osa').trace.spo2), b = min(run('csa').trace.spo2); expect(Math.abs(a - b)).toBeLessThan(4); });
});
describe('sleep stage and position', () => {
  const ve = (o: object) => { const r = run('ohyp', o), T = r.trace; let s = 0; for (const e of r.sch.events) s += vent(T, e.start + 2, e.end - 1); return s / r.sch.events.length; };
  it('a side position eases and REM sleep worsens a partly collapsing airway', () => { const back = ve({ stage: 'N2' }), side = ve({ stage: 'N2', posture: 'left' }), rem = ve({ stage: 'R' }); expect(side).toBeGreaterThan(back * 1.3); expect(rem).toBeLessThan(back); });
});
describe('ventilatory control', () => {
  const env = (g: number, d: number) => { const b = buildScenario('csr', { duration: 400, params: { gain: g, delay: d, noise: 0.4 } }), T = simulate(b.params, b.sch).trace; const o: number[] = []; for (let t = 100; t < 398; t += 2) o.push(max(seg(T, 'drive', t - 1.5, t + 1.5))); return o; };
  it('is stable at baseline gain and delay', () => { const e = env(1, 7); expect(Math.max(...e) / Math.min(...e)).toBeLessThan(1.25); });
  it('waxes, wanes and pauses at high gain and long delay, with a 40 to 110 s cycle', () => { const e = env(2.6, 17); expect(Math.min(...e)).toBeLessThan(0.05); expect(Math.max(...e)).toBeGreaterThan(1.4); const m = e.reduce((a, b) => a + b) / e.length; let up: number[] = []; for (let i = 1; i < e.length; i++) if (e[i - 1] < m && e[i] >= m) up.push(i * 2); const c = (up[up.length - 1] - up[0]) / (up.length - 1); expect(c).toBeGreaterThan(40); expect(c).toBeLessThan(110); });
  it('lengthens the cycle when the delay grows', () => { const cyc = (d: number) => { const e = env(2.6, d), m = e.reduce((a, b) => a + b) / e.length; const u: number[] = []; for (let i = 1; i < e.length; i++) if (e[i - 1] < m && e[i] >= m) u.push(i * 2); return (u[u.length - 1] - u[0]) / (u.length - 1); }; expect(cyc(26)).toBeGreaterThan(cyc(15)); });
});
describe('numerical safety', () => {
  it('stays finite and inside physical bounds across extreme settings', () => { let k = 0; for (const s of SCENARIOS) for (const p of [{ drive: 3, compliance: 0.3, rate: 30 }, { drive: 0.2, compliance: 2.5, rate: 6, narrowing: 1 }, { gain: 5, delay: 35, collapsibility: 20 }, { tongue: 1, palate: 1, oral: 1, splint: 1, stim: 1 }]) { const b = buildScenario(s.id, { duration: 90, params: p }), T = simulate(b.params, b.sch).trace; for (const c of ['vol', 'flow', 'ppl', 'spo2', 'paco2', 'hr', 'av', 'ao', 'ah'] as Channel[]) for (let i = 0; i < T.n; i += 3) if (!Number.isFinite(T[c][i])) k++; expect(MECHANICS.FRC + min(T.vol)).toBeGreaterThan(1.2); expect(MECHANICS.FRC + max(T.vol)).toBeLessThan(4.85); expect(max(T.spo2)).toBeLessThanOrEqual(100); expect(min(T.av)).toBeGreaterThanOrEqual(0); expect(max(T.av)).toBeLessThanOrEqual(1); } expect(k).toBe(0); });
  it('is deterministic for a seed', () => { const a = run('osa', { seed: 5 }).trace, b = run('osa', { seed: 5 }).trace, c = run('osa', { seed: 6 }).trace; expect(a.flow).toEqual(b.flow); expect(a.hr).not.toEqual(c.hr); });
  it('uses a dissociation curve with P50 near 27 mmHg', () => { expect(saturation(27)).toBeGreaterThan(0.45); expect(saturation(27)).toBeLessThan(0.55); expect(saturation(100)).toBeGreaterThan(0.965); });
});
describe('airway geometry', () => {
  const L = new Lumen(JSON.parse(readFileSync('public/models/anatomy.json', 'utf8')).lumen);
  it('matches the areas used by the mechanics', () => { for (const k of ['v', 'o', 'h'] as const) expect(Math.abs(L.area(LEVEL_Z[k], OPEN) / AIRWAY.A0[k] - 1), k + ' ' + L.area(LEVEL_Z[k], OPEN)).toBeLessThan(0.15); });
  it('scales area with the simulated ratio, for front-to-back and lateral collapse alike', () => { for (const lat of [0.1, 0.5, 0.9]) for (const r of [0.7, 0.4, 0.15]) { const q = L.area(LEVEL_Z.v, { ...OPEN, av: r, lat }) / L.area(LEVEL_Z.v, { ...OPEN, lat }); expect(Math.abs(q - r)).toBeLessThan(0.09); } });
  it('never lets the tongue or palate pass through the posterior wall', () => { for (const s of [{ av: 0, ao: 0, ah: 0, lat: 0 }, { av: 0, ao: 0, ah: 0, lat: 0.5 }]) for (let z = 1.487; z < 1.56; z += 0.002) { const q = { ...OPEN, ...s }; expect(L.ant(z) + L.dAnt(z, q)).toBeLessThanOrEqual(L.pos(z) + 1e-6); if (z < 1.535) expect(L.dTongue(z, q)).toBeLessThanOrEqual(L.pos(z) - L.ant(z) + 0.0015); } });
});
