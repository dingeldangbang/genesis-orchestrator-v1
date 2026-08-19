/**
 * 88P3dKart – Geräte-Korrelation über Netzwerke hinweg (real).
 *
 * Merkmale & Konfidenzen gemäß Spezifikation:
 *   MAC-Abgleich 0.95 · RSSI-Pattern 0.70 · Service-UUIDs (Jaccard) 0.80
 *   Zeitliches Muster 0.65 · Fuzzy-Fusion 0.85
 */

export interface DeviceObservation {
  id: string;
  network: 'ble' | 'wifi' | 'usb' | 'lora';
  mac?: string;
  serviceUuids?: string[];
  /** Zeitstempel der Sichtungen (ms) */
  seenAt: number[];
  /** RSSI-Zeitreihe (parallel zu seenAt) */
  rssiSeries?: number[];
}

export interface CorrelationResult {
  confidence: number;
  details: Record<string, number>;
  same: boolean;
}

export function jaccard(a: string[], b: string[]): number {
  const sa = new Set(a);
  const sb = new Set(b);
  if (sa.size === 0 && sb.size === 0) return 0;
  let inter = 0;
  sa.forEach((v) => {
    if (sb.has(v)) inter++;
  });
  const union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}

/** Normalisierte Kreuzkorrelation zweier RSSI-Zeitreihen (−1..1). */
export function rssiCrossCorrelation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 3) return 0;
  const xa = a.slice(-n);
  const xb = b.slice(-n);
  const meanA = xa.reduce((s, v) => s + v, 0) / n;
  const meanB = xb.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = xa[i] - meanA;
    const db = xb[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const den = Math.sqrt(denA * denB);
  return den === 0 ? 0 : num / den;
}

/** Zeitliche Koinzidenz: Anteil überlappender Sichtbarkeitsfenster. */
export function temporalCoincidence(a: number[], b: number[], windowMs = 5000): number {
  if (a.length === 0 || b.length === 0) return 0;
  let overlap = 0;
  for (const ta of a) {
    if (b.some((tb) => Math.abs(tb - ta) <= windowMs)) overlap++;
  }
  return overlap / a.length;
}

const WEIGHTS = { mac: 0.95, rssi: 0.7, uuid: 0.8, temporal: 0.65 };

/**
 * Fuzzy-Fusion: confidence = Σ(w_i·c_i)/Σw_i über die verfügbaren Merkmale.
 * same = true ab Konfidenz 0.85 (Schwellwert der Spezifikation).
 */
export function correlateDevices(a: DeviceObservation, b: DeviceObservation): CorrelationResult {
  const details: Record<string, number> = {};
  let wSum = 0;
  let cSum = 0;

  if (a.mac && b.mac) {
    const c = a.mac.toLowerCase() === b.mac.toLowerCase() ? 1 : 0;
    details.mac = c;
    wSum += WEIGHTS.mac;
    cSum += WEIGHTS.mac * c;
  }
  if (a.rssiSeries && b.rssiSeries) {
    const corr = rssiCrossCorrelation(a.rssiSeries, b.rssiSeries);
    const c = Math.max(0, corr);
    details.rssi = Number(c.toFixed(3));
    wSum += WEIGHTS.rssi;
    cSum += WEIGHTS.rssi * c;
  }
  if (a.serviceUuids && b.serviceUuids) {
    const c = jaccard(a.serviceUuids, b.serviceUuids);
    details.uuid = Number(c.toFixed(3));
    wSum += WEIGHTS.uuid;
    cSum += WEIGHTS.uuid * c;
  }
  const cTemporal = temporalCoincidence(a.seenAt, b.seenAt);
  details.temporal = Number(cTemporal.toFixed(3));
  wSum += WEIGHTS.temporal;
  cSum += WEIGHTS.temporal * cTemporal;

  const confidence = wSum > 0 ? cSum / wSum : 0;
  return { confidence: Number(confidence.toFixed(3)), details, same: confidence >= 0.85 };
}
