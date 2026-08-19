/**
 * RollerGuard Pro – Rekursiver Lernmechanismus.
 *
 * Protokolliert pro Quelle Erfolg/Fehlschlag und passt die
 * Quell-Gewichte adaptiv an: zuverlässige Quellen gewinnen Einfluss auf
 * die Best-Result-Auswahl, unzuverlässige verlieren. Echter Lernkreis,
 * keine Simulation.
 */

const STORE_KEY = 'rollerguard.learning';

export interface SourceStats {
  attempts: number;
  successes: number;
  /** Adaptives Gewicht (0.5 .. 2.0) für die Best-Result-Auswahl */
  weight: number;
  lastUsed: string;
}

export type LearningTable = Record<string, SourceStats>;

function loadTable(): LearningTable {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(STORE_KEY);
    return raw === null ? {} : (JSON.parse(raw) as LearningTable);
  } catch {
    return {};
  }
}

function saveTable(table: LearningTable): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORE_KEY, JSON.stringify(table));
  } catch {
    /* ignorieren */
  }
}

export class RecursiveLearner {
  /** Zeichnet ein Suchergebnis auf und passt das Quell-Gewicht an. */
  record(sourceId: string, success: boolean): SourceStats {
    const table = loadTable();
    const prev = table[sourceId] ?? { attempts: 0, successes: 0, weight: 1, lastUsed: '' };
    const attempts = prev.attempts + 1;
    const successes = prev.successes + (success ? 1 : 0);
    // Erfolgsrate als adaptives Gewicht (0.5 .. 2.0)
    const rate = successes / attempts;
    const weight = Math.max(0.5, Math.min(2.0, 0.5 + rate * 1.5));
    const stats: SourceStats = {
      attempts,
      successes,
      weight: Number(weight.toFixed(3)),
      lastUsed: new Date().toISOString(),
    };
    table[sourceId] = stats;
    saveTable(table);
    return stats;
  }

  weightFor(sourceId: string): number {
    return loadTable()[sourceId]?.weight ?? 1;
  }

  weightMap(): Map<string, number> {
    const table = loadTable();
    return new Map(Object.entries(table).map(([id, s]) => [id, s.weight]));
  }

  summary(): LearningTable {
    return loadTable();
  }

  reset(): void {
    saveTable({});
  }
}

export const recursiveLearner = new RecursiveLearner();
