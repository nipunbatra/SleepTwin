/** Chemoreflex control of breathing with a circulatory delay (minimal form of the Khoo type of model). */
export const NEURAL = {
  P0: 41.6,          // PaCO2 at which chemoreflex drive equals 1 in stable sleep, mmHg
  kc: 0.085,         // central chemoreflex slope, drive per mmHg
  kp: 0.095,         // peripheral chemoreflex slope, drive per mmHg
  kh: 0.035,         // drive per % saturation below 95
  tauC: 45, tauP: 4, // s
  dmax: 3,
};
export function chemoDrive(pc: number, pp: number, satPct: number, gain: number): number {
  const hyp = Math.max(0, 95 - satPct);
  const d = 1 + gain * (NEURAL.kc * (pc - NEURAL.P0) + NEURAL.kp * (pp - NEURAL.P0) * (1 + 0.03 * hyp) + NEURAL.kh * hyp);
  return d < 0.12 ? 0 : Math.min(NEURAL.dmax, d);  // below the apneic threshold the rhythm produces no output
}
