/**
 * RollerGuard Pro – Universelle physikalische Kanäle.
 *
 * Optisch (Webcam/OpenCV, VIN-OCR), magnetisch (Magnetometer),
 * Sub-GHz (Helium LoRaWAN, APRS) und Satellit (GNSS, NTN).
 *
 * Real im Gerät laufen:
 *  - Magnetometer-Scan (Generic Sensor API, falls vorhanden) mit
 *    Basislinien-/Anomalie-Berechnung,
 *  - visuelle Merkmalsextraktion (HSV-Farbhistogramm + LBP-Textur) auf
 *    vom Nutzer bereitgestellten Bildern inkl. Kosinus-Ähnlichkeitsabgleich
 *    (Re-Identification-Suchmuster, Schwellwert 0.75).
 * Alles andere (OpenCV/YOLO-Backend, OCR-Engine, Helium-Key, APRS/RTL-SDR-
 * Hardware, NTN) meldet ehrlich seine Anforderung.
 */

export type ChannelRequirement = 'browser' | 'api-key' | 'native' | 'hardware';

export interface ChannelDef {
  id: string;
  name: string;
  group: 'optisch' | 'magnetisch' | 'subghz' | 'satellit';
  technology: string;
  accuracyM: number;
  requirement: ChannelRequirement;
  requirementDetail: string;
}

export const CHANNEL_DEFS: ChannelDef[] = [
  {
    id: 'webcam-cv',
    name: '📹 Öffentliche Webcams + OpenCV',
    group: 'optisch',
    technology: 'YOLO/DeepSORT-Objekterkennung auf Live-Streams',
    accuracyM: 50,
    requirement: 'native',
    requirementDetail: 'CV-Backend (OpenCV/YOLO) bzw. Stream-Zugang erforderlich',
  },
  {
    id: 'ocr-vin',
    name: '🔍 OCR-Kamera-API (VIN-Erkennung)',
    group: 'optisch',
    technology: 'OCR auf VIN-Region',
    accuracyM: 0.1,
    requirement: 'native',
    requirementDetail: 'OCR-Engine/native Kamera-Brücke erforderlich',
  },
  {
    id: 'reid-visual',
    name: ' Visuelle Merkmalsanalyse (Re-ID)',
    group: 'optisch',
    technology: 'HSV-Farbhistogramm + LBP-Textur + Kosinus-Ähnlichkeit',
    accuracyM: 50,
    requirement: 'browser',
    requirementDetail: 'Läuft real im Gerät auf Nutzer-Bildern (keine Fremd-Streams)',
  },
  {
    id: 'magnetometer',
    name: '🧲 Magnetometer-Scan',
    group: 'magnetisch',
    technology: 'Generic Sensor API (Metalldetektor-Modus)',
    accuracyM: 0.5,
    requirement: 'browser',
    requirementDetail: 'Läuft real, sofern die Magnetometer-API des Geräts existiert',
  },
  {
    id: 'helium',
    name: '🔗 Helium Network (LoRaWAN)',
    group: 'subghz',
    technology: 'Dezentrale LoRaWAN-Hotspots',
    accuracyM: 100,
    requirement: 'api-key',
    requirementDetail: 'Helium-Konto/API-Schlüssel erforderlich',
  },
  {
    id: 'aprs',
    name: '📻 APRS (Amateurfunk 144,800 MHz)',
    group: 'subghz',
    technology: 'APRS-IS/IGate bzw. RF-Empfang',
    accuracyM: 100,
    requirement: 'hardware',
    requirementDetail: 'TNC/SDR-Hardware oder APRS-IS-Zugang erforderlich',
  },
  {
    id: 'gnss',
    name: '🌐 GPS/GLONASS/Galileo (passiv)',
    group: 'satellit',
    technology: 'Geolocation API',
    accuracyM: 5,
    requirement: 'browser',
    requirementDetail: 'Läuft real im Gerät (siehe Suche)',
  },
  {
    id: 'ntn',
    name: '📡 Direct-to-Cell (NTN)',
    group: 'satellit',
    technology: 'Starlink/AST SpaceMobile',
    accuracyM: 50,
    requirement: 'hardware',
    requirementDetail: 'NTN-fähiges Modem/Hardware erforderlich',
  },
];

export const CHANNEL_REQUIREMENT_LABELS: Record<ChannelRequirement, string> = {
  browser: 'läuft real im Gerät',
  'api-key': 'API-Schlüssel erforderlich',
  native: 'native Brücke/Backend erforderlich',
  hardware: 'dedizierte Hardware erforderlich',
};

export interface ChannelStatus extends ChannelDef {
  available: boolean;
  statusLabel: string;
}

export function channelStatus(): ChannelStatus[] {
  const win: any = typeof window !== 'undefined' ? window : {};
  return CHANNEL_DEFS.map((def) => {
    let available = false;
    if (def.requirement === 'browser') {
      if (def.id === 'magnetometer') available = Boolean(win.Magnetometer);
      else if (def.id === 'reid-visual') available = typeof document !== 'undefined';
      else if (def.id === 'gnss') available = Boolean((globalThis as any).navigator?.geolocation);
    }
    return {
      ...def,
      available,
      statusLabel: available ? 'verfügbar' : CHANNEL_REQUIREMENT_LABELS[def.requirement],
    };
  });
}

/* ── Magnetometer: echter Sensor-Scan mit Anomalieprüfung ──────────── */

export interface MagneticScanResult {
  ok: boolean;
  samples: number;
  /** Mittlere Feldstärke in µT */
  baselineMicroTesla?: number;
  /** Maximale Abweichung von der Basislinie in µT */
  maxDeviationMicroTesla?: number;
  anomaly?: boolean;
  detail: string;
}

/**
 * Liest echte Magnetometer-Samples (falls die Sensor-API existiert) und
 * berechnet Basislinie + maximale Abweichung. Abweichung > 5 µT gilt als
 * Anomalie (Metallmasse). Ohne API: ehrliche Meldung.
 */
export function scanMagnetometer(durationMs = 3000): Promise<MagneticScanResult> {
  const win: any = typeof window !== 'undefined' ? window : {};
  if (typeof win.Magnetometer !== 'function') {
    return Promise.resolve({
      ok: false,
      samples: 0,
      detail: 'Magnetometer-API nicht verfügbar – Hardware-Sensor-Zugriff erforderlich',
    });
  }
  return new Promise((resolve) => {
    const readings: number[] = [];
    let sensor: any = null;
    const finish = (detail?: string) => {
      try {
        sensor?.stop();
      } catch {
        /* ignorieren */
      }
      if (readings.length === 0) {
        resolve({
          ok: false,
          samples: 0,
          detail: detail ?? 'Magnetometer lieferte keine Samples (Berechtigung prüfen)',
        });
        return;
      }
      const baseline = readings.reduce((a, b) => a + b, 0) / readings.length;
      const maxDev = Math.max(...readings.map((r) => Math.abs(r - baseline)));
      resolve({
        ok: true,
        samples: readings.length,
        baselineMicroTesla: Number(baseline.toFixed(2)),
        maxDeviationMicroTesla: Number(maxDev.toFixed(2)),
        anomaly: maxDev > 5,
        detail:
          maxDev > 5
            ? `Anomalie: Abweichung ${maxDev.toFixed(2)} µT > 5 µT (Metallmasse möglich)`
            : `Keine Anomalie: max. Abweichung ${maxDev.toFixed(2)} µT`,
      });
    };
    try {
      sensor = new win.Magnetometer({ frequency: 10 });
      sensor.addEventListener('reading', () => {
        const x = Number(sensor.x ?? 0);
        const y = Number(sensor.y ?? 0);
        const z = Number(sensor.z ?? 0);
        readings.push(Math.sqrt(x * x + y * y + z * z));
      });
      sensor.addEventListener('error', () => finish('Sensor-Fehler (Berechtigung/Hardware)'));
      sensor.start();
      setTimeout(() => finish(), durationMs);
    } catch (e) {
      finish(`Magnetometer-Start fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
}

/* ── Visuelle Merkmalsextraktion (Re-Identification) ───────────────── */

export interface VisualSignature {
  /** Normalisiertes HSV-Farbhistogramm (512 Bins) */
  hist: number[];
  /** Normalisiertes LBP-Texturhistogramm (16 Bins) */
  lbp: number[];
}

export interface SearchPattern {
  id: string;
  label: string;
  threshold: number;
  signature: VisualSignature;
  createdAt: string;
}

const PATTERN_KEY = 'rollerguard.visual.patterns';

function loadPatterns(): SearchPattern[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(PATTERN_KEY);
    return raw === null ? [] : (JSON.parse(raw) as SearchPattern[]);
  } catch {
    return [];
  }
}

function savePatterns(patterns: SearchPattern[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PATTERN_KEY, JSON.stringify(patterns));
  } catch {
    /* ignorieren */
  }
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Bild konnte nicht dekodiert werden'));
    img.src = dataUrl;
  });
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

/**
 * Extrahiert die visuelle Signatur (HSV-Histogramm 8×8×8 + LBP-Textur)
 * aus einem Nutzer-Bild. Reale Berechnung auf Canvas-Pixeln.
 */
export async function extractVisualSignature(dataUrl: string): Promise<VisualSignature> {
  const img = await loadImageElement(dataUrl);
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D nicht verfügbar');
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  const hist = new Array<number>(512).fill(0);
  const gray = new Array<number>(size * size).fill(0);
  for (let i = 0; i < size * size; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const [h, s, v] = rgbToHsv(r, g, b);
    const hb = Math.min(7, Math.floor(h / 45));
    const sb = Math.min(7, Math.floor(s * 8));
    const vb = Math.min(7, Math.floor(v * 8));
    hist[hb * 64 + sb * 8 + vb] += 1;
    gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }
  const histSum = hist.reduce((a, b) => a + b, 0) || 1;
  for (let i = 0; i < hist.length; i++) hist[i] /= histSum;

  // LBP: Vergleich mit 8 Nachbarn (im Uhrzeigersinn, Radius 1) → 16-Bin-Histogramm (Code>>4)
  const lbp = new Array<number>(16).fill(0);
  let lbpCount = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const c = gray[y * size + x];
      const neighbors = [
        gray[(y - 1) * size + x],
        gray[(y - 1) * size + x + 1],
        gray[y * size + x + 1],
        gray[(y + 1) * size + x + 1],
        gray[(y + 1) * size + x],
        gray[(y + 1) * size + x - 1],
        gray[y * size + x - 1],
        gray[(y - 1) * size + x - 1],
      ];
      let code = 0;
      for (let k = 0; k < 8; k++) {
        if (neighbors[k] >= c) code |= 1 << k;
      }
      lbp[code >> 4] += 1;
      lbpCount += 1;
    }
  }
  const lbpSum = lbpCount || 1;
  for (let i = 0; i < lbp.length; i++) lbp[i] /= lbpSum;

  return { hist, lbp };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function combinedSimilarity(a: VisualSignature, b: VisualSignature): number {
  // Farbe stärker gewichtet als Textur (wie ReID-Praxis)
  return 0.7 * cosineSimilarity(a.hist, b.hist) + 0.3 * cosineSimilarity(a.lbp, b.lbp);
}

export function registerSearchPattern(
  label: string,
  signature: VisualSignature,
  threshold = 0.75,
): SearchPattern {
  const pattern: SearchPattern = {
    id: `pat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    label: label.trim() || 'Suchmuster',
    threshold,
    signature,
    createdAt: new Date().toISOString(),
  };
  const patterns = loadPatterns();
  patterns.push(pattern);
  savePatterns(patterns);
  return pattern;
}

export function listSearchPatterns(): SearchPattern[] {
  return loadPatterns();
}

export function removeSearchPattern(id: string): void {
  savePatterns(loadPatterns().filter((p) => p.id !== id));
}

export interface VisualMatchResult {
  ok: boolean;
  patternId?: string;
  patternLabel?: string;
  confidence?: number;
  threshold?: number;
  match?: boolean;
  detail: string;
}

/**
 * Gleicht ein Nutzer-Bild mit einem registrierten Suchmuster ab
 * (Kosinus-Ähnlichkeit, Schwellwert des Musters). Reale Berechnung.
 */
export async function matchVisualPattern(
  dataUrl: string,
  patternId: string,
): Promise<VisualMatchResult> {
  const pattern = loadPatterns().find((p) => p.id === patternId);
  if (!pattern) {
    return { ok: false, detail: 'Suchmuster nicht gefunden' };
  }
  try {
    const signature = await extractVisualSignature(dataUrl);
    const confidence = Number(combinedSimilarity(signature, pattern.signature).toFixed(3));
    return {
      ok: true,
      patternId,
      patternLabel: pattern.label,
      confidence,
      threshold: pattern.threshold,
      match: confidence >= pattern.threshold,
      detail:
        confidence >= pattern.threshold
          ? `Übereinstimmung ${confidence} ≥ ${pattern.threshold}`
          : `Keine Übereinstimmung: ${confidence} < ${pattern.threshold}`,
    };
  } catch (e) {
    return { ok: false, patternId, detail: e instanceof Error ? e.message : String(e) };
  }
}
