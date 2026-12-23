export type EventType =
  | 'obstructive-apnea' | 'central-apnea' | 'mixed-apnea'
  | 'obstructive-hypopnea' | 'central-hypopnea' | 'flow-limitation' | 'snoring';
export type Stage = 'W' | 'N1' | 'N2' | 'N3' | 'R';
export type Posture = 'supine' | 'left' | 'right';
export type Mechanism = 'tongue' | 'palate' | 'lateral' | 'multilevel' | 'predisposed' | 'epiglottic';

/** Collapse levels: velopharynx (behind the soft palate), oropharynx (behind the tongue), hypopharynx (epiglottic). */
export interface LevelWeights { v: number; o: number; h: number }

export interface RespEvent {
  id: number; type: EventType; start: number; end: number;
  mechanism: Mechanism; w: LevelWeights;
  /** share of narrowing taken by the lateral walls rather than the anterior wall, 0..1 */
  lat: number;
  /** severity multiplier for partial events, about 0.7..1.3 */
  sev: number;
  /** strength of thoracoabdominal paradox, 0..1 */
  paradox: number;
  arousal: boolean; arousalMag: number;
}

export interface Params {
  drive: number;            // multiplier on respiratory drive, 1 = baseline
  rate: number;             // breaths/min
  narrowing: number;        // fixed anatomical narrowing, 0..1
  tongue: number;           // posterior tongue position, 0..1
  palate: number;           // posterior soft palate position, 0..1
  collapsibility: number;   // shift of pharyngeal closing pressure, cmH2O, 0 = baseline
  compliance: number;       // multiplier on lung compliance
  gain: number;             // chemoreflex controller gain multiplier
  delay: number;            // circulatory delay lung to chemoreceptor, s
  oral: number;             // mouth opening, 0 = closed, 1 = open
  splint: number;           // positive airway pressure, arbitrary 0..1 (never shown as a pressure)
  advance: number;          // mandibular advancement, 0..1
  stim: number;             // upper airway muscle stimulation, 0..1
  hr: number;               // resting heart rate, /min
  noise: number;            // breath-to-breath variability multiplier
}
export const DEFAULTS: Params = {
  drive: 1, rate: 14, narrowing: 0, tongue: 0, palate: 0, collapsibility: 0, compliance: 1,
  gain: 1, delay: 7, oral: 0, splint: 0, advance: 0, stim: 0, hr: 62, noise: 1,
};
/** Shift of pharyngeal closing pressure with sleep stage and with lying on the side, cmH2O. */
export const STAGE_SHIFT: Record<Stage, number> = { W: -6, N1: 0, N2: 0, N3: -1.4, R: 2.2 };
export const POSTURE_SHIFT = -2.6;
export interface Schedule {
  duration: number; seed: number; events: RespEvent[];
  /** piecewise-constant, sorted by t */
  stages: { t: number; stage: Stage }[];
  postures: { t: number; posture: Posture }[];
}
export const MECH: Record<Mechanism, { w: LevelWeights; lat: number; label: string; text: string }> = {
  tongue: { w: { v: 0.18, o: 1, h: 0.45 }, lat: 0.12, label: 'Tongue base', text: 'The tongue base moves towards the posterior pharyngeal wall and closes the retroglossal airway.' },
  palate: { w: { v: 1, o: 0.08, h: 0 }, lat: 0.25, label: 'Soft palate', text: 'The soft palate closes against the posterior and lateral pharyngeal walls behind the nose.' },
  lateral: { w: { v: 0.75, o: 1, h: 0.35 }, lat: 0.94, label: 'Lateral walls', text: 'The side walls of the pharynx move inwards. The midline view changes little, so check the cross-section.' },
  multilevel: { w: { v: 1, o: 0.85, h: 0.45 }, lat: 0.4, label: 'Multilevel', text: 'Palate, tongue base and side walls narrow together.' },
  predisposed: { w: { v: 1, o: 0.6, h: 0.2 }, lat: 0.45, label: 'Narrow airway with reduced muscle tone', text: 'A small airway stays open awake because dilator muscles compensate. When their activity falls in sleep, the same airway collapses.' },
  epiglottic: { w: { v: 0.05, o: 0.25, h: 1 }, lat: 0.1, label: 'Epiglottis', text: 'The epiglottis folds back over the laryngeal inlet.' },
};
export const EVENT_LABEL: Record<EventType, string> = {
  'obstructive-apnea': 'Obstructive apnea', 'central-apnea': 'Central apnea', 'mixed-apnea': 'Mixed apnea',
  'obstructive-hypopnea': 'Obstructive hypopnea', 'central-hypopnea': 'Central hypopnea',
  'flow-limitation': 'Inspiratory flow limitation', snoring: 'Snoring',
};
