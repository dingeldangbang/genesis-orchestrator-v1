/**
 * 88P3dKart – Erkennung & Unterscheidung von Wänden und Menschen.
 *
 * Reale Klassifikation aus Messwerten (Geometrie + Sensorfusion):
 *   Geometrie:  Höhe, Breite/Höhe-Verhältnis, Fläche, Volumen, Bewegung
 *   mmWave:     Atemfrequenz (Person 0.15–0.4 Hz, kleine Tiere 0.3–1.5 Hz)
 *   Thermik:    Haut-/Körpertemperatur (Person ~36.5 °C, Hund/Katze 37.5–39.5 °C)
 *   Signatur:   BLE/Wi-Fi/UWB → elektronisches Gerät
 *
 * Ohne Messwerte wird ehrlich „unknown" zurückgegeben — es werden keine
 * Objekte erfunden. Personen/Tiere bleiben Live-only (DSGVO-Regel aus
 * colors.ts wird von der Persistenz erzwungen).
 */

export interface DiscriminationInput {
  /** Objekthöhe in Metern */
  heightM?: number;
  /** Breite/Höhe-Verhältnis */
  aspectRatio?: number;
  isMoving?: boolean;
  /** Geschwindigkeit (m/s) */
  speedMs?: number;
  /** Atemfrequenz aus mmWave-Messung (Hz) */
  breathingHz?: number;
  /** Thermische Signatur (°C) */
  temperatureC?: number;
  /** BLE/Wi-Fi/UWB-Signatur vorhanden */
  hasElectronicSignature?: boolean;
  areaM2?: number;
  volumeM3?: number;
  /** Geometrische Öffnung (Tür/Fenster) */
  isOpening?: boolean;
}

export type DiscriminationClass =
  | 'wall'
  | 'floor'
  | 'ceiling'
  | 'furniture'
  | 'device'
  | 'exit'
  | 'window'
  | 'person'
  | 'animal'
  | 'unknown';

export interface DiscriminationResult {
  classification: DiscriminationClass;
  confidence: number;
  evidence: string[];
  persistable: boolean;
}

const PERSON_BREATHING: [number, number] = [0.15, 0.4];
const ANIMAL_BREATHING: [number, number] = [0.3, 1.5];
const PERSON_TEMP: [number, number] = [35.5, 37.2];
const ANIMAL_TEMP: [number, number] = [37.5, 39.5];

function inRange(v: number, r: [number, number]): boolean {
  return v >= r[0] && v <= r[1];
}

/**
 * Entscheidungsbaum (Spezifikation §2.2) + Sensorfusion.
 * Konfidenz = erfüllte Kriterien / anwendbare Kriterien (reale Rechnung).
 */
export function discriminate(input: DiscriminationInput): DiscriminationResult {
  const evidence: string[] = [];
  const {
    heightM,
    aspectRatio,
    isMoving,
    speedMs,
    breathingHz,
    temperatureC,
    hasElectronicSignature,
    areaM2,
    volumeM3,
    isOpening,
  } = input;

  const hasGeometry = typeof heightM === 'number';

  // ── 1) Elektronische Signatur → Gerät ──
  if (hasElectronicSignature) {
    evidence.push('Elektronische Signatur (BLE/Wi-Fi/UWB) erkannt');
    return { classification: 'device', confidence: 0.95, evidence, persistable: true };
  }

  // ── 2) Öffnung → Ausgang/Fenster ──
  if (isOpening) {
    evidence.push('Geometrische Öffnung erkannt');
    return { classification: 'exit', confidence: 0.9, evidence, persistable: true };
  }

  // ── 3) Statische Raumstruktur ──
  if (hasGeometry && isMoving === false) {
    if (heightM! < 0.1 && (areaM2 ?? 0) >= 0.5) {
      evidence.push(`Flach (${heightM!.toFixed(2)} m) mit Fläche ${(areaM2 ?? 0).toFixed(1)} m²`);
      return { classification: 'floor', confidence: 0.85, evidence, persistable: true };
    }
    if (heightM! < 0.3 && (areaM2 ?? 0) >= 2) {
      evidence.push(`Flach und großflächig (${(areaM2 ?? 0).toFixed(1)} m²) → Wand`);
      return { classification: 'wall', confidence: 0.85, evidence, persistable: true };
    }
    if ((volumeM3 ?? 0) > 0.2) {
      evidence.push(`Kompaktes Volumen ${(volumeM3 ?? 0).toFixed(2)} m³, unbewegt → Möbel`);
      return { classification: 'furniture', confidence: 0.8, evidence, persistable: true };
    }
  }

  // ── 4) Bewegung + Geometrie: Person/Tier-Kandidaten ──
  let personScore = 0;
  let personCriteria = 0;
  let animalScore = 0;
  let animalCriteria = 0;

  if (hasGeometry && typeof aspectRatio === 'number' && isMoving === true) {
    // Geometrie-Entscheidungsbaum
    if (heightM! >= 1.2 && heightM! <= 2.2 && aspectRatio < 0.7) {
      personScore += 1;
      evidence.push(`Geometrie passt zu Person (Höhe ${heightM!.toFixed(2)} m, Verhältnis ${aspectRatio.toFixed(2)})`);
    }
    personCriteria += 1;

    if (heightM! < 1.2 && aspectRatio > 0.5) {
      animalScore += 1;
      evidence.push(`Geometrie passt zu Tier (Höhe ${heightM!.toFixed(2)} m, Verhältnis ${aspectRatio.toFixed(2)})`);
    }
    animalCriteria += 1;
  }

  if (typeof speedMs === 'number' && isMoving === true) {
    if (speedMs >= 0.5 && speedMs <= 5.0) {
      personScore += 0.5;
      personCriteria += 0.5;
      evidence.push(`Geschwindigkeit ${speedMs.toFixed(1)} m/s im Personenbereich`);
    }
    if (speedMs >= 0.5 && speedMs <= 8.0) {
      animalScore += 0.5;
      animalCriteria += 0.5;
    }
  }

  // ── 5) mmWave-Atemfrequenz (starkes Merkmal) ──
  if (typeof breathingHz === 'number') {
    if (inRange(breathingHz, PERSON_BREATHING)) {
      personScore += 2;
      evidence.push(`Atemfrequenz ${breathingHz.toFixed(2)} Hz im Personenband (0.15–0.4 Hz)`);
    } else if (inRange(breathingHz, ANIMAL_BREATHING) && (heightM ?? 0) < 1.2) {
      animalScore += 2;
      evidence.push(`Atemfrequenz ${breathingHz.toFixed(2)} Hz im Tierband (0.3–1.5 Hz)`);
    } else {
      evidence.push(`Atemfrequenz ${breathingHz.toFixed(2)} Hz außerhalb der Bänder`);
    }
    personCriteria += 2;
    animalCriteria += 2;
  }

  // ── 6) Thermische Signatur ──
  if (typeof temperatureC === 'number') {
    if (inRange(temperatureC, PERSON_TEMP)) {
      personScore += 1.5;
      evidence.push(`Temperatur ${temperatureC.toFixed(1)} °C passt zu Mensch (~36.5 °C)`);
    } else if (inRange(temperatureC, ANIMAL_TEMP)) {
      animalScore += 1.5;
      evidence.push(`Temperatur ${temperatureC.toFixed(1)} °C passt zu Tier (37.5–39.5 °C)`);
    }
    personCriteria += 1.5;
    animalCriteria += 1.5;
  }

  const personConfidence = personCriteria > 0 ? personScore / personCriteria : 0;
  const animalConfidence = animalCriteria > 0 ? animalScore / animalCriteria : 0;

  if (personConfidence >= 0.6 && personConfidence >= animalConfidence) {
    return {
      classification: 'person',
      confidence: Number(Math.min(1, personConfidence).toFixed(2)),
      evidence,
      persistable: false, // DSGVO: niemals speichern
    };
  }
  if (animalConfidence >= 0.6) {
    return {
      classification: 'animal',
      confidence: Number(Math.min(1, animalConfidence).toFixed(2)),
      evidence,
      persistable: false, // DSGVO: niemals speichern
    };
  }

  if (evidence.length === 0) {
    evidence.push('Keine ausreichenden Messwerte – Klassifikation verweigert (keine Simulation)');
  } else {
    evidence.push('Merkmale nicht eindeutig – Ergebnis „unknown"');
  }
  // Unknown observations are not persistable: classification uncertainty must fail closed.
  return { classification: 'unknown', confidence: 0, evidence, persistable: false };
}

/** Kurzbericht für Audit/UI. */
export function formatDiscrimination(r: DiscriminationResult): string {
  return `${r.classification} (Konfidenz ${(r.confidence * 100).toFixed(0)} %) – ${r.evidence.join('; ')}`;
}
