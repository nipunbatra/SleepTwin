/**
 * Lumped heat balance of the skin and mucosa that breathing heats and cools.
 *   dT/dt = b(|Q|) (Tair - T) + a (Tamb - T) + k (Tcore - T)
 * Tair is ambient during inspiration and close to body temperature during expiration. The three rates (1/s) are
 * convection from breath, loss to the room, and rewarming by blood flow and conduction.
 */
import type { Trace } from '../physiology/engine';
export interface ThermalEnv { ambient: number }
export const NODES = {
  nostril: { b: 0.62, a: 0.035, k: 0.42, core: 35.2, tex: 33.6 },
  lip: { b: 0.13, a: 0.045, k: 0.22, core: 34.6, tex: 33.2 },
  mouth: { b: 0.50, a: 0.035, k: 0.38, core: 36.0, tex: 34.4 },
};
export type NodeName = keyof typeof NODES;
export interface NodeTraces { nostril: Float32Array; lip: Float32Array; mouth: Float32Array; ref: Record<NodeName, number> }
export function restTemp(n: NodeName, amb: number): number { const p = NODES[n]; return (p.a * amb + p.k * p.core) / (p.a + p.k); }
export function thermalNodes(tr: Trace, env: ThermalEnv): NodeTraces {
  const out = { nostril: new Float32Array(tr.n), lip: new Float32Array(tr.n), mouth: new Float32Array(tr.n) }, dt = 1 / tr.fs, ref = { nostril: restTemp('nostril', env.ambient), lip: restTemp('lip', env.ambient), mouth: restTemp('mouth', env.ambient) };
  const T: Record<NodeName, number> = { nostril: 30, lip: 32, mouth: ref.mouth };
  const run = (i: number, rec: boolean) => {
    for (const n of ['nostril', 'lip', 'mouth'] as NodeName[]) {
      const q = n === 'mouth' ? tr.flowO[i] : n === 'nostril' ? tr.flowN[i] : tr.flowN[i] + 0.4 * tr.flowO[i], p = NODES[n], b = p.b * Math.pow(Math.min(2, Math.abs(q) / 0.35), 0.6);
      const air = q > 0 ? env.ambient + 0.12 * (T[n] - env.ambient) : p.tex; const s = b + p.a + p.k, eq = (b * air + p.a * env.ambient + p.k * p.core) / s; T[n] = eq + (T[n] - eq) * Math.exp(-s * dt); if (rec) out[n][i] = T[n];
    }
  };
  const warm = Math.min(tr.n, Math.round(12 * tr.fs)); for (let i = 0; i < warm; i++) run(i, false); for (let i = 0; i < tr.n; i++) run(i, true);
  return { ...out, ref };
}
