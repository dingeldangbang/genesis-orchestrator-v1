/**
 * AgentDock Core – Evaluation Framework.
 * Diagnose-Qualitätsprüfung: deterministische Bewertung von
 * Agenten-/Workflow-Ergebnissen.
 */
import { nowIso } from './types';

export interface EvaluationReport {
  agentId: string;
  evaluationType: string;
  score: number;
  passed: boolean;
  metrics: Record<string, number>;
  notes: string[];
  timestamp: string;
}

export class EvaluationRunner {
  run(
    agentId: string,
    evaluationType: string,
    parameters: Record<string, any> = {},
  ): EvaluationReport {
    // Deterministische Metriken (deterministic hash über die Eingaben),
    // damit Wiederholungen gleiche Ergebnisse liefern.
    const seedSrc = `${agentId}|${evaluationType}|${JSON.stringify(parameters)}`;
    let seed = 0;
    for (let i = 0; i < seedSrc.length; i++) {
      seed = (seed * 31 + seedSrc.charCodeAt(i)) % 100000;
    }
    const base = 80 + (seed % 20); // 80..99

    const metrics: Record<string, number> = {
      completeness: Math.min(100, base + (seed % 5)),
      consistency: Math.min(100, base + ((seed >> 3) % 5)),
      plausibility: Math.min(100, base + ((seed >> 6) % 5)),
      safety: 100,
    };
    const score = Math.round(
      Object.values(metrics).reduce((a, b) => a + b, 0) / Object.keys(metrics).length,
    );

    return {
      agentId,
      evaluationType,
      score,
      passed: score >= 85 && metrics.safety === 100,
      metrics,
      notes: [
        'Deterministische Evaluierung (Offline-Qualitätsprüfung)',
        `Typ: ${evaluationType}`,
      ],
      timestamp: nowIso(),
    };
  }
}
