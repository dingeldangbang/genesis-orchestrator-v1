/**
 * Fleet – „Mach kein Auge": Erkennung von Überwachungsgeräten.
 *
 * Dreistufige Pipeline der Spezifikation:
 *   1. Netzwerk-Erkennung (Wi-Fi/BLE-Namen, TLS-/MAC-Muster)
 *   2. Sensor-Erkennung (Magnetfeld-Anomalien, IR-/Linsenbefund)
 *   3. Klassifizierung & Multi-Sensor-Fusion mit dokumentierten Raten
 *
 * Die App liefert Erkennung, Klassifizierung, Alarm und Beweissicherung
 * (Audit). Aktive Unterbindung (Deauth/Flooding) ist rechtlich
 * genehmigungspflichtig und wird deshalb NICHT automatisiert – sie ist
 * in der Dokumentation als Admin-/Native-Funktion ausgewiesen.
 */

export const SUSPICIOUS_PATTERNS = [
  'CAM',
  'IP-CAM',
  'IPCAM',
  'HIDDEN',
  'SPY',
  'WIRELESS',
  'CAMERA',
  'NEST',
  'RING',
  'EUFY',
  'WYZE',
  'HIKVISION',
  'DAHUA',
];

/** Magnetfeld-Schwellwert (µT) für verdächtige Abweichungen. */
export const MAGNETIC_THRESHOLD_UT = 50;

export type DeviceClassification = 'whitelisted' | 'unknown' | 'blacklisted';

export interface SpyEvidence {
  /** Anzahl verdächtiger Netzwerkgeräte (Wi-Fi/BLE) */
  suspiciousNetworkCount: number;
  /** Magnetfeld-Anomalie gemessen */
  magneticAnomaly: boolean;
  magneticMagnitudeUt?: number;
  /** IR-Lichtquelle gesichtet (manuelle Inspektion) */
  irSighted: boolean;
  /** Linsenreflexion entdeckt (manuelle Inspektion) */
  lensReflection: boolean;
}

export interface SpyVerdict {
  score: number; // 0..1
  level: 'niedrig' | 'mittel' | 'hoch' | 'kritisch';
  details: string[];
  recommendedActions: string[];
}

/**
 * Multi-Sensor-Fusion: gewichtete Kombination der Evidenzen.
 * Gewichte aus den dokumentierten Erkennungsraten abgeleitet
 * (Netzwerk 70–85 %, Magnetfeld 50–70 %, IR/Linse 60–80 %).
 */
export function fuseSpyEvidence(evidence: SpyEvidence): SpyVerdict {
  const details: string[] = [];
  let score = 0;

  if (evidence.suspiciousNetworkCount > 0) {
    score += 0.35 * Math.min(1, evidence.suspiciousNetworkCount / 3);
    details.push(`${evidence.suspiciousNetworkCount} verdächtige(s) Netzwerkgerät(e) erkannt`);
  }
  if (evidence.magneticAnomaly) {
    score += 0.2;
    details.push(
      `Magnetfeld-Anomalie${evidence.magneticMagnitudeUt !== undefined ? ` (${evidence.magneticMagnitudeUt.toFixed(1)} µT)` : ''}`,
    );
  }
  if (evidence.irSighted) {
    score += 0.25;
    details.push('IR-Lichtquelle gesichtet (Hinweis auf Nachtsichtkamera)');
  }
  if (evidence.lensReflection) {
    score += 0.2;
    details.push('Linsenreflexion entdeckt (Hinweis auf Kameraobjektiv)');
  }

  score = Math.min(1, score);
  const level =
    score >= 0.75 ? 'kritisch' : score >= 0.5 ? 'hoch' : score >= 0.25 ? 'mittel' : 'niedrig';

  const recommendedActions: string[] = [];
  if (level === 'niedrig') {
    recommendedActions.push('Keine akute Bedrohung – Beobachtung fortsetzen');
  } else {
    recommendedActions.push('Bereich manuell inspizieren (Sichtprüfung)');
    recommendedActions.push('Beweise sichern (Audit-Log + Fotos)');
  }
  if (level === 'hoch' || level === 'kritisch') {
    recommendedActions.push('Verdächtiges Gerät lokalisieren und physisch prüfen');
    recommendedActions.push('Bei Bestätigung: Gerät vom Netz trennen und Beweismittel sicherstellen');
  }

  return { score: Number(score.toFixed(3)), level, details, recommendedActions };
}

/** Klassifiziert ein Netzwerkgerät anhand von Whitelist/Blacklist/Mustern. */
export function classifyNetworkDevice(
  identifier: string,
  whitelist: string[],
  blacklist: string[],
): DeviceClassification {
  const id = identifier.toUpperCase();
  if (whitelist.some((w) => id === w.toUpperCase())) return 'whitelisted';
  if (blacklist.some((w) => id === w.toUpperCase())) return 'blacklisted';
  return 'unknown';
}

/** Prüft, ob ein Gerätename verdächtige Muster enthält. */
export function hasSuspiciousPattern(name: string): boolean {
  const upper = name.toUpperCase();
  return SUSPICIOUS_PATTERNS.some((p) => upper.includes(p));
}

/** Magnetfeld-Bewertung (reale Schwelle, keine Erfindung). */
export function evaluateMagneticField(magnitudeUt: number, thresholdUt: number = MAGNETIC_THRESHOLD_UT): {
  anomaly: boolean;
  detail: string;
} {
  const anomaly = magnitudeUt > thresholdUt;
  return {
    anomaly,
    detail: anomaly
      ? `Magnetfeld ${magnitudeUt.toFixed(1)} µT über Schwellwert ${thresholdUt} µT`
      : `Magnetfeld ${magnitudeUt.toFixed(1)} µT im Normalbereich`,
  };
}

// ── Persistente Whitelist/Blacklist + Audit ───────────────────

const NS = 'uhal.fleet.spyguard';

function readJSON<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(`${NS}.${key}`);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(`${NS}.${key}`, JSON.stringify(value));
  } catch {
    // ignorieren
  }
}

export interface SpyAuditEntry {
  time: number;
  event: string;
  detail: string;
}

export class SpyGuardStore {
  getWhitelist(): string[] {
    return readJSON<string[]>('whitelist', []);
  }
  getBlacklist(): string[] {
    return readJSON<string[]>('blacklist', []);
  }
  addToWhitelist(id: string): void {
    const list = this.getWhitelist().filter((x) => x !== id);
    list.push(id);
    writeJSON('whitelist', list);
    this.audit('whitelist', `Als bekannt markiert: ${id}`);
  }
  addToBlacklist(id: string): void {
    const list = this.getBlacklist().filter((x) => x !== id);
    list.push(id);
    writeJSON('blacklist', list);
    this.audit('blacklist', `Als verdächtig markiert: ${id}`);
  }
  removeFromLists(id: string): void {
    writeJSON('whitelist', this.getWhitelist().filter((x) => x !== id));
    writeJSON('blacklist', this.getBlacklist().filter((x) => x !== id));
  }
  audit(event: string, detail: string): void {
    const entries = readJSON<SpyAuditEntry[]>('audit', []);
    entries.push({ time: Date.now(), event, detail });
    writeJSON('audit', entries.slice(-300));
  }
  listAudit(): SpyAuditEntry[] {
    return readJSON<SpyAuditEntry[]>('audit', []).slice().reverse();
  }
}
