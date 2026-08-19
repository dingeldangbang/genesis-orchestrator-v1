/**
 * 88P3dKart – Kartierungsfortschritt nur aus korrelierten Netzwerkdaten.
 *
 * Anforderung (Abschnitt E): Die 3D-Karte wird nur so weit erstellt, wie
 * aus den korrelierten Netzwerk-/Sensordaten hervorgeht. Bereiche ohne
 * ausreichende Korrelation bleiben als Lücken markiert, bis eine weitere
 * Begehung Daten liefert. Reine Bewertung realer Eingaben – nichts wird
 * hinzugerechnet.
 */

export interface MappingCell {
  id: string;
  x: number;
  y: number;
  /** Korrelations-Konfidenz aus Netzwerk-/Sensordaten (0..1) */
  correlationConfidence: number;
  /** Liegen überhaupt Daten (RSSI/UWB/LiDAR) für diese Zelle vor? */
  hasData: boolean;
}

export interface ProgressReport {
  mapped: MappingCell[];
  unmapped: MappingCell[];
  noData: MappingCell[];
  percentMapped: number;
}

export function evaluateMappingProgress(cells: MappingCell[], threshold = 0.6): ProgressReport {
  const mapped: MappingCell[] = [];
  const unmapped: MappingCell[] = [];
  const noData: MappingCell[] = [];

  for (const cell of cells) {
    if (!cell.hasData) {
      noData.push(cell);
    } else if (cell.correlationConfidence >= threshold) {
      mapped.push(cell);
    } else {
      unmapped.push(cell);
    }
  }

  const percentMapped = cells.length === 0 ? 0 : (mapped.length / cells.length) * 100;
  return {
    mapped,
    unmapped,
    noData,
    percentMapped: Number(percentMapped.toFixed(1)),
  };
}

/**
 * Korrelations-Konfidenz einer Zelle aus mehreren Datenquellen
 * (gewichtete Kombination, echte Rechnung nach Fuzzy-Fusions-Muster).
 */
export function combineCorrelation(sources: Array<{ confidence: number; weight: number }>): number {
  let wSum = 0;
  let cSum = 0;
  for (const s of sources) {
    const c = Math.max(0, Math.min(1, s.confidence));
    const w = Math.max(0, s.weight);
    wSum += w;
    cSum += w * c;
  }
  return wSum === 0 ? 0 : Number((cSum / wSum).toFixed(3));
}
