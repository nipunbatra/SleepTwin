/** Simulator results against published ranges. Printed as JSON for measure.py. */
import { simulate, type Channel, type Trace } from '../../src/physiology/engine';
import { buildScenario, type ScenarioId } from '../../src/physiology/scenarios';
const run = (id: ScenarioId, o = {}) => { const b = buildScenario(id, o); return simulate(b.params, b.sch); }, seg = (T: Trace, c: Channel, a: number, b: number) => [...T[c].subarray(Math.round(a * T.fs), Math.round(b * T.fs))], mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const N = run('normal').trace, vol = seg(N, 'vol', 30, 150), rises: number[] = []; for (let i = 1; i < vol.length; i++) if (vol[i - 1] < 0.2 && vol[i] >= 0.2) rises.push(i / N.fs);
const vt = mean(rises.slice(1).map((t, i) => { const s = vol.slice(Math.round(rises[i] * N.fs), Math.round(t * N.fs)); return Math.max(...s) - Math.min(...s); })), rate = 60 * (rises.length - 1) / (rises[rises.length - 1] - rises[0]), ab = seg(N, 'ab', 60, 75), exc = (v: number) => 62 * Math.tanh(v * 0.05 / 0.062);
const b = buildScenario('csr', { duration: 400, params: { gain: 2.6, delay: 17, noise: 0.4 } }), C = simulate(b.params, b.sch).trace, env: number[] = []; for (let t = 100; t < 398; t += 1) env.push(Math.max(...seg(C, 'drive', t - 3, t + 3))); const m = mean(env), up: number[] = []; for (let i = 1; i < env.length; i++) if (env[i - 1] < m && env[i] >= m) up.push(i);
const c = (name: string, value: number, unit: string, lo: number, hi: number, ref: string) => ({ name, value: +value.toFixed(2), unit, range: [lo, hi], ref, ok: value >= lo && value <= hi });
console.log(JSON.stringify([
  c('Tidal volume', vt * 1000, 'mL', 400, 600, 'tidal'), c('Breathing rate', rate, 'per minute', 12, 20, 'textbook'), c('Arterial CO₂', mean(seg(N, 'paco2' as Channel, 60, 150)), 'mmHg', 35, 45, 'textbook'), c('Oxygen saturation', mean(seg(N, 'spo2', 60, 150)), '%', 95, 100, 'textbook'),
  c('Diaphragm movement, quiet breathing', exc(Math.max(...ab)) - exc(Math.min(...ab)), 'mm', 10, 25, 'boussuges'), c('Cheyne-Stokes cycle length', (up[up.length - 1] - up[0]) / (up.length - 1), 's', 45, 90, 'csrsp'),
]));
