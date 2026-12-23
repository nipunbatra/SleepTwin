import { AnatomyModel, BodyState, REST } from '../anatomy/model';
import { clamp } from '../core/rng';
import { Clock } from '../core/clock';
import { sample, simulate, SimResult } from '../physiology/engine';
import { buildScenario, ScenarioId, ScenarioOptions } from '../physiology/scenarios';
import { EVENT_LABEL, RespEvent } from '../physiology/types';
import { beatPhase, sense, SensorConfig, SENSOR_DEFAULTS, Signals, SignalId } from '../sensors/psg';
import { info } from '../content/info';
import type { Chan } from './strip';
export interface Sim { res: SimResult; sig: Signals; id?: ScenarioId }
export function makeSim(id: ScenarioId, o: ScenarioOptions = {}, sc: Partial<SensorConfig> = {}): Sim { const b = buildScenario(id, o), res = simulate(b.params, b.sch); return { res, sig: sense(res, { ...SENSOR_DEFAULTS, ...sc }), id }; }
export const wrap = (res: SimResult, sc: Partial<SensorConfig> = {}): Sim => ({ res, sig: sense(res, { ...SENSOR_DEFAULTS, ...sc }) });
export const ui = { exaggeration: 1.5, ext: 0, yaw: 0 };
export function bodyState(s: Sim, t: number): BodyState {
  const T = s.res.trace, g = (c: Parameters<typeof sample>[1]) => sample(T, c, t), p = s.res.params, ab = g('ab'), ph = beatPhase(s.res.beats, t);
  return { ...REST, shape: { av: g('av'), ao: g('ao'), ah: g('ah'), lat: g('lat'), tongue: 0, palate: 0, advance: p.advance }, rc: g('rc'), ab, dia: ab, exaggeration: ui.exaggeration, beat: Math.exp(-(((ph - 0.36) / 0.1) ** 2)), drive: g('drive'), time: t, ext: ui.ext, yaw: ui.yaw, jaw: 0.1 * p.oral, advance: 0.006 * p.advance, flow: g('flow'), vol: g('vol'), oral: p.oral > 0 ? clamp(Math.abs(g('flowO')) / Math.max(0.02, Math.abs(g('flow'))), 0, 1) * 0.85 : 0, gg: g('gg') };
}
export function eventAt(ev: RespEvent[], t: number, lead = 0, tail = 0): RespEvent | undefined { return ev.find(e => t >= e.start - lead && t <= e.end + tail); }
const peak = (a: Float32Array, i0: number, i1: number) => { let m = 0; for (let i = Math.max(0, i0); i <= Math.min(a.length - 1, i1); i++) m = Math.max(m, Math.abs(a[i])); return m; };
export interface Status { airway: 'Open' | 'Narrowed' | 'Closed'; drive: 'Present' | 'Reduced' | 'Absent'; effort: 'Present' | 'Reduced' | 'Increased' | 'Absent'; flow: 'Present' | 'Reduced' | 'Absent'; spo2: number }
export function status(s: Sim, t: number): Status {
  const T = s.res.trace, i = Math.round((t - T.t0) * T.fs), w = Math.round(4.4 * T.fs), a = Math.min(sample(T, 'av', t), sample(T, 'ao', t), sample(T, 'ah', t)), pm = peak(T.pmus, i - w, i), q = peak(T.flow, i - w, i), d = peak(T.drive, i - w, i);
  return { airway: a < 0.03 ? 'Closed' : a < 0.72 ? 'Narrowed' : 'Open', drive: d < 0.12 ? 'Absent' : d < 0.55 ? 'Reduced' : 'Present', effort: pm < 0.6 ? 'Absent' : pm < 4 ? 'Reduced' : pm > 9.5 ? 'Increased' : 'Present', flow: q < 0.045 ? 'Absent' : q < 0.2 ? 'Reduced' : 'Present', spo2: sample(T, 'spo2', t) };
}
/** One-sentence description of what is happening now, tied to the event timeline. */
export function phase(s: Sim, t: number): string {
  const ev = s.res.sch.events, next = ev.find(e => t < e.end + 24 && t >= e.start - 9.5); if (!next) return s.id === 'csr' ? periodic(s, t) : 'Regular breathing. The diaphragm contracts, chest pressure falls and air flows in.';
  const e = next, k = (t - e.start) / (e.end - e.start); if (t > e.end) { const d = t - e.end; if (d < 2.2) return e.type.startsWith('central') ? 'Drive returns and breathing resumes.' : e.arousal ? 'The airway reopens with an arousal.' : 'The airway reopens without a visible arousal.'; if (d < 14) return 'Recovery breaths. Ventilation overshoots while oxygen is still falling at the finger.'; return 'Breathing settles. Oxygen saturation is recovering.'; }
  switch (e.type) {
    case 'obstructive-apnea': return t < e.start - 4 ? 'The airway begins to narrow as muscle tone falls.' : t < e.start ? 'Flow limitation. Effort continues but flow no longer rises with it.' : k < 0.3 ? 'The airway is closed. The diaphragm still contracts, but no air enters the lungs.' : k < 0.7 ? 'Effort increases against the closed airway. Chest and abdomen move in opposition.' : 'Rising CO₂ and falling O₂ strengthen each attempt to breathe.';
    case 'central-apnea': return t < e.start ? 'Breathing is still regular.' : k < 0.3 ? 'Drive has stopped. The diaphragm is relaxed and the airway is open.' : k < 0.75 ? 'No effort and no airflow. CO₂ rises slowly.' : 'CO₂ approaches the level at which breathing restarts.';
    case 'mixed-apnea': return t < e.start ? 'Regular breathing.' : k < 0.5 ? 'First part: no effort and no airflow.' : 'Second part: effort returns, but the airway is closed.';
    case 'obstructive-hypopnea': return 'Hypopnea. Flow is reduced, not absent, against a narrowed airway.'; case 'central-hypopnea': return 'Central hypopnea. Drive, effort and flow are reduced together.'; case 'flow-limitation': return 'Inspiratory flow reaches a plateau although effort rises.'; case 'snoring': return 'The narrowed airway vibrates. Ventilation is almost unchanged.';
  }
}
function periodic(s: Sim, t: number) { const T = s.res.trace, a = peak(T.drive, Math.round((t - 9) * T.fs), Math.round((t - 5) * T.fs)), b = peak(T.drive, Math.round((t - 4) * T.fs), Math.round(t * T.fs)); return b < 0.12 ? 'Pause. PaCO₂ has fallen below the apneic threshold, so the rhythm produces no output.' : b > a * 1.04 ? 'Ventilation is growing. The chemoreceptors are responding to blood that left the lungs many seconds ago.' : 'Ventilation is shrinking after the overshoot.'; }
export function chan(s: () => Sim, id: SignalId, over: Partial<Chan> = {}): Chan { const q = info(id); return { id, label: q.label, unit: q.unit === 'a.u.' ? '' : q.unit, color: q.color, range: q.range, data: () => s().sig[id], fs: 25, t0: () => s().sig.t0, valid: () => s().sig.valid[id], beats: id === 'ecg' || id === 'ppg' ? () => s().res.beats : undefined, fmt: ({ spo2: v => v.toFixed(0), hr: v => v.toFixed(0), co2: v => v.toFixed(0), flow: v => (Math.abs(v) < 0.005 ? '0.00' : v.toFixed(2)), volume: v => v.toFixed(2), ppl: v => v.toFixed(0) } as Record<string, (v: number) => string>)[id], ...over }; }
export const stripEvents = (s: Sim) => s.res.sch.events.map(e => ({ start: e.start, end: e.end, label: EVENT_LABEL[e.type] }));
export interface App { clock: Clock; model: AnatomyModel; stage: import('../anatomy/stage').Stage; go: (page: string, arg?: unknown) => void; transport: import('./transport').Transport }
export interface Page { el: HTMLElement; frame: (t: number, dark: boolean) => void; show?: (arg?: unknown) => void; hide?: () => void; sim?: () => Sim | undefined }
