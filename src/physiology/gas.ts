/** Two-compartment (lung, tissue) O2 and CO2 exchange. Pressures in mmHg, volumes in L, time in s. */
export const GAS = {
  PIO2: 149, VD: 0.15, Qdot: 5 / 60, SCO2: 0.0065, VTCO2: 13, VTO2: 4.2, MCO2: 0.19 / 60, MO2: 0.235 / 60, AaDO2: 9, Hb: 0.2,
  CO2STORE: 1.7, // CO2 also dissolves in lung tissue and blood, so its effective alveolar volume is larger
};
/** Severinghaus (1979) oxyhaemoglobin dissociation, fraction 0..1. */
export function saturation(po2: number): number { const p = Math.max(1, po2); return 1 / (23400 / (p * p * p + 150 * p) + 1); }
export function o2Content(po2: number): number { return GAS.Hb * saturation(po2) + 0.00003 * po2; }
export interface GasState { pao2: number; paco2: number; pvco2: number; cvo2: number }
export function gasInit(): GasState {
  const pa = 42; return { pao2: 98, paco2: pa, pvco2: pa + GAS.MCO2 / (GAS.Qdot * GAS.SCO2), cvo2: o2Content(98 - GAS.AaDO2) - GAS.MO2 / GAS.Qdot };
}
/** Advance alveolar and tissue gas by dt. qin is inspiratory flow (>=0), vt the last tidal volume. */
export function gasStep(g: GasState, qin: number, vt: number, lungVolume: number, dt: number) {
  const fresh = qin * Math.max(0, 1 - GAS.VD / Math.max(vt, 0.16)); // dead space removes a fixed share of each breath
  const exCO2 = GAS.Qdot * GAS.SCO2 * (g.pvco2 - g.paco2);
  const ca = o2Content(g.pao2 - GAS.AaDO2), exO2 = GAS.Qdot * (ca - g.cvo2);
  g.paco2 += dt * (863 * exCO2 - fresh * g.paco2) / (lungVolume * GAS.CO2STORE);
  g.pao2 += dt * (fresh * (GAS.PIO2 - g.pao2) - 863 * exO2) / lungVolume;
  g.pvco2 += dt * (GAS.MCO2 - exCO2) / (GAS.VTCO2 * GAS.SCO2);
  g.cvo2 += dt * (exO2 - GAS.MO2) / GAS.VTO2;
  g.pao2 = Math.min(148, Math.max(18, g.pao2)); g.paco2 = Math.min(110, Math.max(12, g.paco2)); g.cvo2 = Math.max(0.03, g.cvo2);
}
