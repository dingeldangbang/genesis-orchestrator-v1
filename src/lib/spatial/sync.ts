/**
 * 88P3dKart – Mesh-Zeitsynchronisation (realer Konsens-Algorithmus).
 *
 * Random Broadcast Consensus:
 *   t_i ← t_i + α · Σ_j∈Nachbarn (t_j − t_i)
 * Konvergiert gegen den Mittelwert aller Knotenzeiten (Garantie für
 * symmetrische Nachbarschaft). Keine Simulation: berechnet echte
 * Iterationen auf übergebenen (realen) Knotenzeiten.
 */

export interface ConsensusStep {
  iteration: number;
  times: number[];
  spread: number;
}

export interface ConsensusResult {
  converged: boolean;
  iterations: number;
  finalTimes: number[];
  mean: number;
  trace: ConsensusStep[];
}

export function consensusSync(
  initialTimes: number[],
  neighbors: number[][],
  alpha = 0.1,
  maxIterations = 100,
  epsilon = 1e-3,
): ConsensusResult {
  if (initialTimes.length === 0) {
    return { converged: true, iterations: 0, finalTimes: [], mean: 0, trace: [] };
  }
  let times = [...initialTimes];
  const trace: ConsensusStep[] = [{ iteration: 0, times: [...times], spread: spreadOf(times) }];

  for (let it = 1; it <= maxIterations; it++) {
    const next = times.map((ti, i) => {
      const nbrs = neighbors[i] ?? [];
      let delta = 0;
      for (const j of nbrs) {
        if (j >= 0 && j < times.length && j !== i) delta += times[j] - ti;
      }
      return ti + alpha * delta;
    });
    times = next;
    const spread = spreadOf(times);
    trace.push({ iteration: it, times: [...times], spread });
    if (spread < epsilon) {
      return {
        converged: true,
        iterations: it,
        finalTimes: times,
        mean: meanOf(times),
        trace,
      };
    }
  }
  return {
    converged: false,
    iterations: maxIterations,
    finalTimes: times,
    mean: meanOf(times),
    trace,
  };
}

function meanOf(values: number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function spreadOf(values: number[]): number {
  return Math.max(...values) - Math.min(...values);
}

/** Batterieoptimierte Scan-Intervalle gemäß Spezifikation. */
export type MotionState = 'moving' | 'standing' | 'night' | 'emergency';

export function scanIntervalMs(state: MotionState): number {
  switch (state) {
    case 'moving':
      return 1000;
    case 'standing':
      return 5000;
    case 'night':
      return 60000;
    case 'emergency':
      return 100;
  }
}
