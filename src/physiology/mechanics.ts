/** Respiratory mechanics: one compliant compartment behind a variable resistance. Units: L, s, cmH2O. */
import { clamp } from '../core/rng';
export const MECHANICS = {
  CL: 0.2,        // lung compliance, L/cmH2O
  CW: 0.16,       // chest wall compliance, supine, L/cmH2O
  FRC: 2.2,       // functional residual capacity, supine, L
  P1: 7.7,        // peak inspiratory muscle pressure at drive = 1, cmH2O
  Rlow: 1.8,      // lower airway and tissue resistance, cmH2O.s/L
  K2: 1.2,        // turbulent (Rohrer) term, cmH2O.s2/L2
  PPL0: -5,       // resting pleural pressure at FRC, cmH2O
  Vmax: 2.6, Vmin: -0.95, // inspiratory and expiratory reserve about FRC, L
};
/** Elastic recoil of the respiratory system about FRC. It stiffens smoothly near both limits, which bounds lung volume. */
export function recoil(V: number, compliance: number): number {
  const C = 1 / (1 / (MECHANICS.CL * compliance) + 1 / MECHANICS.CW);
  const lim = V >= 0 ? MECHANICS.Vmax : -MECHANICS.Vmin;
  const x = clamp(Math.abs(V) / lim, 0, 0.985);
  return (V / C) / (1 - x * x * x * x);
}
/** Inspiratory muscle pressure shape over one breath phase (0..1): rising through inspiration, passive decay after. */
export function muscleShape(phase: number, ti: number, period: number): number {
  if (phase < ti) return Math.pow(Math.sin((Math.PI / 2) * (phase / ti)), 1.05);
  return Math.exp(-((phase - ti) * period) / 0.28);
}
