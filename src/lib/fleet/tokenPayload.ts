/**
 * Fleet – BLE-Token-Payloads (reale Parser, keine Simulation).
 *
 * Advertising-Struktur der Akku-Token (nRF52840, Spezifikation §1.4):
 *   Manufacturer Specific Data, Company ID 0x0059
 *   Byte 0-1: Company ID (0x0059, Little Endian)
 *   Byte 2-3: ACCEL_X (int16)
 *   Byte 4-5: ACCEL_Y (int16)
 *   Byte 6-7: ACCEL_Z (int16)
 *   Byte 8:   Battery Level (%)
 */

export const TOKEN_COMPANY_ID = 0x0059;

/** Beschleunigungs-Skala: ±2 g → 16384 LSB/g (Standard nRF52840). */
export const ACCEL_LSB_PER_G = 16384;

export interface TokenAdvertising {
  accelX: number; // g
  accelY: number; // g
  accelZ: number; // g
  batteryPercent: number;
  magnitudeG: number;
}

function int16(hi: number, lo: number): number {
  const v = (hi << 8) | lo;
  return v & 0x8000 ? v - 0x10000 : v;
}

/**
 * Parst die Manufacturer-Specific-Daten eines Token-Advertisings.
 * Erwartet die Bytes INKL. Company ID (Web Bluetooth: dataView ab Offset 0
 * nach der Company-ID; hier werden beide Varianten unterstützt).
 */
export function parseTokenAdvertising(bytes: Uint8Array | number[]): TokenAdvertising {
  const b = Array.from(bytes);
  let offset = 0;
  if (b.length >= 2 && (b[0] | (b[1] << 8)) === TOKEN_COMPANY_ID) offset = 2;
  // accelX (2) + accelY (2) + accelZ (2) + battery (1) = 7 Bytes Nutzdaten
  if (b.length < offset + 7) {
    throw new Error(`Token-Payload zu kurz: ${b.length} Bytes (min. ${offset + 7} erforderlich)`);
  }
  // Little Endian: lo-Byte zuerst (Byte 2-3 = ACCEL_X, 4-5 = ACCEL_Y, 6-7 = ACCEL_Z)
  const accelX = int16(b[offset + 1], b[offset + 0]) / ACCEL_LSB_PER_G;
  const accelY = int16(b[offset + 3], b[offset + 2]) / ACCEL_LSB_PER_G;
  const accelZ = int16(b[offset + 5], b[offset + 4]) / ACCEL_LSB_PER_G;
  const batteryPercent = Math.max(0, Math.min(100, b[offset + 6]));
  return {
    accelX,
    accelY,
    accelZ,
    batteryPercent,
    magnitudeG: Math.sqrt(accelX * accelX + accelY * accelY + accelZ * accelZ),
  };
}

/** Bewegungsstatus aus Beschleunigung (echt berechnet). */
export function isTokenMoving(adv: TokenAdvertising, stillThresholdG = 0.08): boolean {
  return adv.magnitudeG > 1 + stillThresholdG || adv.magnitudeG < 1 - stillThresholdG;
}

/**
 * Batterieoptimierte Advertising-Intervalle (Spezifikation §1.4):
 * Normalbetrieb 1 s · Bewegung 500 ms · Standby 5 s.
 */
export function advertisingIntervalMs(moving: boolean, standby: boolean): number {
  if (standby) return 5000;
  return moving ? 500 : 1000;
}

// ─── QR-Code-Integration (Spezifikation: sichere Token-Anbindung) ──

export interface TokenQrPayload {
  token_id: string;
  mac: string;
  name: string;
  pairing_code: string;
  company_id: string;
  battery_type?: string;
  firmware_version?: string;
  /** ISO-Zeitstempel; zeitlich begrenzter QR-Code (Sicherheitsmechanismus) */
  expires_at?: string;
}

const MAC_RE = /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/;

/** Parst & validiert einen Token-QR-Code (JSON). Echte Prüfung, kein Raten. */
export function parseTokenQr(text: string, now: number = Date.now()): TokenQrPayload {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('QR-Inhalt ist kein gültiges JSON');
  }
  const d = data as Record<string, unknown>;
  const required = ['token_id', 'mac', 'name', 'pairing_code', 'company_id'];
  for (const key of required) {
    if (typeof d[key] !== 'string' || (d[key] as string).trim() === '') {
      throw new Error(`QR-Payload: Pflichtfeld „${key}" fehlt oder ist leer`);
    }
  }
  if (!MAC_RE.test(d.mac as string)) {
    throw new Error(`QR-Payload: ungültige MAC-Adresse „${d.mac}"`);
  }
  const payload = d as unknown as TokenQrPayload;
  if (payload.expires_at) {
    const expires = new Date(payload.expires_at).getTime();
    if (!Number.isFinite(expires)) throw new Error('QR-Payload: expires_at ist kein gültiger Zeitstempel');
    if (now > expires) {
      throw new Error('QR-Code abgelaufen (zeitlich begrenzte Gültigkeit) – bitte neuen Code erzeugen');
    }
  }
  return payload;
}

/** Erzeugt einen zeitlich begrenzten QR-Payload (real: TTL wird gesetzt). */
export function createTokenQrPayload(
  input: Omit<TokenQrPayload, 'expires_at'>,
  ttlMs: number = 5 * 60 * 1000,
  now: number = Date.now(),
): TokenQrPayload {
  return { ...input, expires_at: new Date(now + ttlMs).toISOString() };
}

// ─── Bulk-Import (CSV) ────────────────────────────────────────

export interface CsvParseResult {
  tokens: TokenQrPayload[];
  errors: Array<{ line: number; error: string }>;
}

/**
 * Bulk-Import: CSV mit Kopfzeile
 * token_id,mac,name,pairing_code[,company_id[,battery_type[,firmware_version]]]
 */
export function parseTokenCsv(text: string): CsvParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const result: CsvParseResult = { tokens: [], errors: [] };
  if (lines.length < 2) {
    result.errors.push({ line: 0, error: 'CSV benötigt Kopfzeile + mindestens eine Datenzeile' });
    return result;
  }
  const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idx = {
    token_id: header.indexOf('token_id'),
    mac: header.indexOf('mac'),
    name: header.indexOf('name'),
    pairing_code: header.indexOf('pairing_code'),
    company_id: header.indexOf('company_id'),
    battery_type: header.indexOf('battery_type'),
    firmware_version: header.indexOf('firmware_version'),
  };
  if (idx.token_id < 0 || idx.mac < 0 || idx.name < 0 || idx.pairing_code < 0) {
    result.errors.push({
      line: 1,
      error: 'Kopfzeile muss token_id, mac, name, pairing_code enthalten',
    });
    return result;
  }
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    try {
      const payload: TokenQrPayload = {
        token_id: cols[idx.token_id],
        mac: cols[idx.mac],
        name: cols[idx.name],
        pairing_code: cols[idx.pairing_code],
        company_id: idx.company_id >= 0 && cols[idx.company_id] ? cols[idx.company_id] : '0059',
      };
      if (idx.battery_type >= 0 && cols[idx.battery_type]) payload.battery_type = cols[idx.battery_type];
      if (idx.firmware_version >= 0 && cols[idx.firmware_version]) payload.firmware_version = cols[idx.firmware_version];
      parseTokenQr(JSON.stringify(payload)); // Validierung wiederverwenden
      result.tokens.push(payload);
    } catch (e) {
      result.errors.push({ line: i + 1, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return result;
}

// ─── Polar Heart Rate Measurement (0x2A37, realer BLE-Standard) ──

export interface HeartRateMeasurement {
  bpm: number;
  sensorContact?: 'supported-not-detected' | 'supported-detected';
  energyExpendedKJ?: number;
  rrIntervalsS: number[];
}

/** Parst das Heart-Rate-Measurement-Characteristic (Bluetooth-SIG-Format). */
export function parseHeartRateMeasurement(bytes: Uint8Array | number[]): HeartRateMeasurement {
  const b = Array.from(bytes);
  if (b.length < 2) throw new Error('HR-Measurement zu kurz');
  const flags = b[0];
  const hr16 = (flags & 0x01) !== 0;
  let offset = 1;
  let bpm: number;
  if (hr16) {
    bpm = b[offset] | (b[offset + 1] << 8);
    offset += 2;
  } else {
    bpm = b[offset];
    offset += 1;
  }
  const result: HeartRateMeasurement = { bpm, rrIntervalsS: [] };

  const contact = (flags >> 1) & 0x03;
  if (contact === 2) result.sensorContact = 'supported-not-detected';
  if (contact === 3) result.sensorContact = 'supported-detected';

  if ((flags & 0x08) !== 0) {
    result.energyExpendedKJ = b[offset] | (b[offset + 1] << 8);
    offset += 2;
  }
  if ((flags & 0x10) !== 0) {
    while (offset + 1 < b.length) {
      const rr = b[offset] | (b[offset + 1] << 8);
      result.rrIntervalsS.push(rr / 1024); // RR-Intervalle in 1/1024 s
      offset += 2;
    }
  }
  return result;
}

/** RMSSD aus RR-Intervallen (reale HRV-Kennzahl). */
export function rmssd(rrIntervalsS: number[]): number | null {
  if (rrIntervalsS.length < 2) return null;
  let sum = 0;
  for (let i = 1; i < rrIntervalsS.length; i++) {
    const d = rrIntervalsS[i] - rrIntervalsS[i - 1];
    sum += d * d;
  }
  return Math.sqrt(sum / (rrIntervalsS.length - 1));
}
