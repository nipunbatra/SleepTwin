/** Collapsible upper airway: three compliant levels in series with a nasal and an oral inlet. */
import { clamp } from '../core/rng';
export const AIRWAY = {
  A0: { v: 1.46, o: 2.13, h: 2.94 },     // relaxed open area, cm2 (matches the anatomical lumen mesh)
  k: { v: 0.62, o: 0.43, h: 0.86 },     // resistance = k / A^2, cmH2O.s/L with A in cm2
  Rnasal: 3.6,                         // nose to velopharynx, cmH2O.s/L
  Gmouth: 0.55,                        // conductance of a fully open mouth, L/s/cmH2O
  PC0: -13,                            // baseline closing pressure in stable sleep, cmH2O
  width: 2.1,                          // cmH2O over which a level opens
  tau: 0.06,                           // wall time constant, s
  Rmax: 4e5,
};
/** Tube law: fraction of open area at a given transmural pressure (lumen minus closing pressure). */
export function tubeLaw(ptm: number): number { return ptm <= 0 ? 0 : 1 - Math.exp(-Math.pow(ptm / AIRWAY.width, 1.25)); }
export function levelResistance(k: number, areaCm2: number): number {
  return areaCm2 < 0.003 ? AIRWAY.Rmax : Math.min(AIRWAY.Rmax, k / (areaCm2 * areaCm2));
}
/** Vibration strength for snoring: needs flow through a partly narrowed segment; none when open or closed. */
export function snoreDrive(flow: number, ratio: number): number {
  if (flow <= 0.03) return 0;
  const narrow = clamp((0.62 - ratio) / 0.3) * clamp((ratio - 0.015) / 0.05);
  return narrow * clamp(flow / 0.3, 0, 1.5);
}
