import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { unzlibSync } from 'fflate';
import { simulate } from '../src/physiology/engine';
import { buildScenario, ScenarioId } from '../src/physiology/scenarios';
import { sense, SENSOR_DEFAULTS } from '../src/sensors/psg';
import { thermalNodes } from '../src/sensors/thermalNode';
import { ahi, score } from '../src/learn/scoring';
import { BENCH_DEFAULTS, evaluate, makeTrial, PRESETS } from '../src/learn/benchmark';
import { NIGHT_FS, planNight, PROFILES, runNight, sleepSeconds, zoom } from '../src/night/night';
import { writeEdf } from '../src/dataset/edf';
import { encodePng } from '../src/dataset/png';
const run = (id: ScenarioId, o = {}) => { const b = buildScenario(id, o); return simulate(b.params, b.sch); };
describe('sensors', () => {
  it('nostril temperature falls on inspiration, rises on expiration, and flattens in apnea', () => { const r = run('csa'), n = thermalNodes(r.trace, { ambient: 23 }), e = r.sch.events[1], fs = r.trace.fs, sp = (a: number, b: number) => { const x = n.nostril.subarray(a * fs | 0, b * fs | 0); return Math.max(...x) - Math.min(...x); }; expect(sp(2, 14)).toBeGreaterThan(1); expect(sp(e.start + 9, e.end - 1)).toBeLessThan(0.45 * sp(2, 14)); });
  it('thermal contrast shrinks in a warm room', () => { const r = run('normal'), sp = (a: number) => { const x = thermalNodes(r.trace, { ambient: a }).nostril; return Math.max(...x) - Math.min(...x); }; expect(sp(31)).toBeLessThan(0.45 * sp(20)); });
  it('nasal sensors lose the breath when breathing turns oral, the thermistor does not', () => { const a = sense(run('normal')), b = sense(run('normal', { params: { oral: 1, palate: 1.2 } })), amp = (x: Float32Array) => Math.max(...x) - Math.min(...x); expect(amp(b.nasalPressure)).toBeLessThan(0.45 * amp(a.nasalPressure)); expect(amp(b.thermistor)).toBeGreaterThan(0.6 * amp(a.thermistor)); });
  it('a failed sensor is flagged and does not touch the others', () => { const r = run('osa'), a = sense(r), b = sense(r, { ...SENSOR_DEFAULTS, failures: [{ sensor: 'thorax', kind: 'dropout', start: 40, end: 80 }] }); expect(b.valid.thorax![50 * 25]).toBe(0); expect(b.valid.thorax![90 * 25]).toBe(1); expect(b.abdomen).toEqual(a.abdomen); });
});
describe('educational scorer', () => {
  const kinds: [ScenarioId, string][] = [['osa', 'obstructive-apnea'], ['csa', 'central-apnea'], ['mixed', 'mixed-apnea'], ['ohyp', 'hypopnea']];
  it.each(kinds)('%s is scored as %s', (id, want) => { const r = run(id), s = score(sense(r)); const hit = r.sch.events.filter(e => s.some(x => x.type === want && x.start < e.end && x.end > e.start)).length; expect(hit, JSON.stringify(s.map(x => [x.type, x.start.toFixed(0), x.end.toFixed(0), x.effort.map(v => v.toFixed(2))]))).toBeGreaterThanOrEqual(r.sch.events.length - 1); });
  it('finds nothing in normal breathing or simple snoring', () => { expect(score(sense(run('normal'))).length).toBe(0); expect(score(sense(run('snore'))).length).toBe(0); });
  it('cannot type an apnea without an effort channel', () => { const s = score(sense(run('osa')), { apnea: 'thermistor', effort: [], useSpo2: true }); expect(s.length).toBeGreaterThan(0); expect(s.every(x => x.type === 'apnea-unclassified')).toBe(true); });
  it('uses sleep time as the AHI denominator', () => { expect(ahi(new Array(30).fill({ type: 'x' }), 6 * 3600)).toBe(5); });
});
describe('night simulation', () => {
  it('is reproducible, and a zoomed event is identical to the original run', async () => { const p = planNight(PROFILES[3], 4, 1.2), a = await runNight(p, undefined, 1e9), b = await runNight(planNight(PROFILES[3], 4, 1.2), undefined, 1e9); expect(a.trace.spo2).toEqual(b.trace.spo2); const e = p.sch.events[Math.floor(p.sch.events.length / 2)], z = zoom(a, Math.floor(e.start) - 5, e.end + 5, 25); for (let t = Math.ceil(e.start); t < e.end; t++) { const u = z.trace.pmus[Math.round((t - z.trace.t0) * 25) - 1], w = a.trace.pmus[t * NIGHT_FS - 1]; expect(u).toBeCloseTo(w, 6); } });
  it('sleep time excludes wake', () => { const p = planNight(PROFILES[0], 2); expect(sleepSeconds(p.sch)).toBeLessThan(p.sch.duration); expect(sleepSeconds(p.sch)).toBeGreaterThan(0.6 * p.sch.duration); expect(p.sch.events.every(e => { let s = 'W'; for (const q of p.sch.stages) if (q.t <= e.start) s = q.stage; return s !== 'W'; })).toBe(true); });
});
describe('sensing benchmark', () => {
  const T = Array.from({ length: 200 }, (_, i) => makeTrial(i, BENCH_DEFAULTS)), g = (n: string) => evaluate(T, PRESETS.find(p => p.name === n)!.s);
  it('airflow or oximetry alone separates obstructive from central near chance; adding torso motion resolves it', () => { const rows = PRESETS.map(p => [p.name, +evaluate(T, p.s).ovc.toFixed(3), +evaluate(T, p.s).balanced.toFixed(3)]); console.log(rows.map(r => r.join('  ')).join('\n')); expect(g('Pulse oximeter').ovc).toBeLessThan(0.7); expect(g('Thermal nostril region').ovc).toBeLessThan(0.76); expect(g('Thermal nostril + chest and abdomen motion apart').ovc).toBeGreaterThan(0.9); expect(g('Cannula + thermistor + both belts').ovc).toBeGreaterThan(0.93); });
});
describe('exports', () => {
  it('writes a valid EDF+ layout', () => { const n = 30, a = Float32Array.from({ length: n * 25 }, (_, i) => Math.sin(i / 10)), b = writeEdf([{ label: 'Flow', unit: 'L/s', fs: 25, data: a }, { label: 'SpO2', unit: '%', fs: 1, data: new Float32Array(n).fill(96), min: 50, max: 100 }, { label: 'Tiny', unit: 'a.u.', fs: 1, data: Float32Array.from({ length: n }, (_, i) => -1.23456789e-5 * i) }], [{ onset: 5, duration: 12.5, text: 'Obstructive apnea (synthetic)' }], { recording: 'SleepTwin synthetic' }); const s = new TextDecoder('latin1').decode(b.subarray(0, 1024)); expect(s.slice(192, 197)).toBe('EDF+C'); expect(+s.slice(236, 244)).toBe(n); expect(+s.slice(184, 192)).toBe(1280); expect(s.slice(256 + 4 * 104, 256 + 4 * 120)).toMatch(/^[0-9 .-]+$/); writeFileSync('/tmp/sleeptwin-test.edf', b); });
  it('writes a decodable 16-bit PNG', () => { const px = Uint16Array.from({ length: 12 }, (_, i) => 29000 + i * 111), p = encodePng(4, 3, px); expect([...p.slice(0, 4)]).toEqual([137, 80, 78, 71]); let o = 8, d = new Uint8Array(); const v = new DataView(p.buffer); while (o < p.length) { const l = v.getUint32(o), t = String.fromCharCode(...p.slice(o + 4, o + 8)); if (t === 'IDAT') d = p.slice(o + 8, o + 8 + l) as Uint8Array<ArrayBuffer>; o += 12 + l; } const r = unzlibSync(d); expect((r[1] << 8) | r[2]).toBe(29000); });
});
describe('overnight scoring', () => {
  it('agrees with ground truth on event type when sensors work', async () => {
    const tab: Record<string, Record<string, number>> = {}; let ok = 0, n = 0, extra = 0, tot = 0;
    for (const [pi, seed] of [[3, 1], [4, 2], [5, 3]]) { const p = planNight(PROFILES[pi], seed, 4), r = await runNight(p, undefined, 1e9), s = score(sense(r, { ...SENSOR_DEFAULTS, seed }), { apnea: 'thermistor', hypopnea: 'nasalPressure', effort: ['thorax', 'abdomen'], useSpo2: true, arousal: r.trace.arousal });
      for (const e of p.sch.events) { if (e.type === 'snoring' || e.type === 'flow-limitation') continue; const h = s.find(x => x.start < e.end - 3 && x.end > e.start + 3), want = e.type.includes('hypopnea') ? 'hypopnea' : e.type, got = h?.type ?? 'missed'; (tab[want] ??= {})[got] = (tab[want][got] ?? 0) + 1; n++; if (got === want) ok++; } tot += s.length; extra += s.filter(x => !p.sch.events.some(e => x.start < e.end && x.end > e.start)).length; }
    console.log(JSON.stringify(tab), 'agree', (ok / n).toFixed(3), 'extra', extra, 'of', tot); expect(ok / n).toBeGreaterThan(0.8); expect(extra / tot).toBeLessThan(0.1);
  });
});
