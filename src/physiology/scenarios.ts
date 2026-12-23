import { Rng } from '../core/rng';
import { EventType, MECH, POSTURE_SHIFT, STAGE_SHIFT, Mechanism, Params, DEFAULTS, Posture, RespEvent, Schedule, Stage } from './types';

export function makeEvent(id: number, type: EventType, start: number, dur: number, rng: Rng, mechanism: Mechanism = 'multilevel'): RespEvent {
  const m = MECH[mechanism], central = type.startsWith('central');
  // Arousal is common but not universal after obstructive events, and less common after central ones.
  const pA = type === 'snoring' ? 0 : central ? 0.35 : type === 'flow-limitation' ? 0.4 : 0.8;
  return { id, type, start, end: start + dur, mechanism, w: { ...m.w }, lat: m.lat, sev: rng.range(0.8, 1.2), paradox: rng.range(0.3, 1), arousal: rng.next() < pA, arousalMag: rng.range(0.35, 1.25) };
}
export type ScenarioId = 'normal' | 'osa' | 'csa' | 'csr' | 'mixed' | 'ohyp' | 'chyp' | 'fl' | 'snore' | 'recovery';
export interface Scenario { id: ScenarioId; name: string; type?: EventType; summary: string }
export const SCENARIOS: Scenario[] = [
  { id: 'normal', name: 'Normal breathing', summary: 'Drive, effort and airflow move together. The airway stays open.' },
  { id: 'snore', name: 'Snoring', type: 'snoring', summary: 'A partly narrowed airway vibrates. Ventilation is nearly preserved. Snoring alone does not establish sleep apnea.' },
  { id: 'fl', name: 'Inspiratory flow limitation', type: 'flow-limitation', summary: 'Effort rises but inspiratory flow reaches a plateau.' },
  { id: 'ohyp', name: 'Obstructive hypopnea', type: 'obstructive-hypopnea', summary: 'Airflow falls substantially but does not stop, against a narrowed airway.' },
  { id: 'chyp', name: 'Central hypopnea', type: 'central-hypopnea', summary: 'Drive falls, so effort and airflow fall together. The airway stays open.' },
  { id: 'osa', name: 'Obstructive apnea', type: 'obstructive-apnea', summary: 'The airway closes. The diaphragm keeps contracting, but almost no air moves.' },
  { id: 'csa', name: 'Central apnea', type: 'central-apnea', summary: 'Drive stops. The airway may stay open, but nothing moves the air.' },
  { id: 'mixed', name: 'Mixed apnea', type: 'mixed-apnea', summary: 'Effort is absent at first, then returns against a closed airway.' },
  { id: 'csr', name: 'Periodic breathing (Cheyne-Stokes pattern)', summary: 'High feedback gain and a long circulatory delay make ventilation wax, wane and pause.' },
  { id: 'recovery', name: 'Recovery breathing', type: 'obstructive-apnea', summary: 'After the airway reopens, several large breaths follow while blood gases are corrected.' },
];
export interface ScenarioOptions { seed?: number; duration?: number; eventDuration?: number; mechanism?: Mechanism; params?: Partial<Params>; first?: number; gap?: number; stage?: Stage; posture?: Posture }
export function buildScenario(id: ScenarioId, o: ScenarioOptions = {}): { params: Params; sch: Schedule } {
  const seed = o.seed ?? 7, rng = new Rng(seed * 7919 + 13), dur = o.duration ?? 180, D = o.eventDuration ?? 26, sc = SCENARIOS.find(s => s.id === id)!;
  const params: Params = { ...DEFAULTS };
  if (id === 'csr') Object.assign(params, { gain: 2.6, delay: 17, noise: 0.5 });
  Object.assign(params, o.params);
  // Scripted events mute most of the stage and posture effect so that they always occur. When a user picks a stage or a
  // position here, the full effect is restored, so a milder event can disappear on the side or worsen in REM sleep.
  if (o.stage || o.posture) params.collapsibility += 0.88 * (STAGE_SHIFT[o.stage ?? 'N2'] + (o.posture && o.posture !== 'supine' ? POSTURE_SHIFT : 0));
  const events: RespEvent[] = [];
  if (sc.type) {
    let t = o.first ?? 22, k = 0; const long = sc.type === 'snoring' || sc.type === 'flow-limitation';
    while (t + D < dur - 6) { const d = long ? D * 1.5 : D * rng.range(0.88, 1.14); events.push(makeEvent(k++, sc.type, t, d, rng, o.mechanism)); t += d + (o.gap ?? 30) * rng.range(0.85, 1.2); }
  }
  return { params, sch: { duration: dur, seed, events, stages: [{ t: 0, stage: o.stage ?? 'N2' }], postures: [{ t: 0, posture: o.posture ?? 'supine' }] } };
}
