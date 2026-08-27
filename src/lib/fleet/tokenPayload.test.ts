import { describe, expect, it } from 'vitest';
import {
  ACCEL_LSB_PER_G,
  TOKEN_COMPANY_ID,
  advertisingIntervalMs,
  createTokenQrPayload,
  isTokenMoving,
  parseHeartRateMeasurement,
  parseTokenAdvertising,
  parseTokenCsv,
  parseTokenQr,
  rmssd,
} from './tokenPayload';

/** 1 g auf jeder Achse, Battery 88 % (Nutzdaten ohne Company-ID). */
const PAYLOAD_1G = [0x00, 0x40, 0x00, 0x40, 0x00, 0x40, 88]; // 16384 = 0x4000

describe('Fleet – BLE-Token Advertising (Company 0x0059)', () => {
  it('parst Nutzdaten ohne Company-ID-Präfix', () => {
    const adv = parseTokenAdvertising(PAYLOAD_1G);
    expect(adv.accelX).toBeCloseTo(1, 4);
    expect(adv.accelY).toBeCloseTo(1, 4);
    expect(adv.accelZ).toBeCloseTo(1, 4);
    expect(adv.batteryPercent).toBe(88);
    expect(adv.magnitudeG).toBeCloseTo(Math.sqrt(3), 3);
  });

  it('parst Nutzdaten inkl. Company-ID-Präfix (Little Endian 0x59 0x00)', () => {
    const adv = parseTokenAdvertising([0x59, 0x00, ...PAYLOAD_1G]);
    expect(adv.accelX).toBeCloseTo(1, 4);
    expect(adv.batteryPercent).toBe(88);
    expect(TOKEN_COMPANY_ID).toBe(0x0059);
  });

  it('interpretiert negative Beschleunigungen korrekt (int16, Little Endian)', () => {
    // -16384 = 0xC000 → Little Endian: 0x00, 0xC0
    const adv = parseTokenAdvertising([0x00, 0xc0, 0x00, 0x00, 0x00, 0x00, 50]);
    expect(ACCEL_LSB_PER_G).toBe(16384);
    expect(adv.accelX).toBeCloseTo(-1, 4);
    expect(adv.accelY).toBeCloseTo(0, 4);
    expect(adv.magnitudeG).toBeCloseTo(1, 3);
  });

  it('verweigert zu kurze Payloads ehrlich', () => {
    expect(() => parseTokenAdvertising([0x59, 0x00, 0x01])).toThrowError(/zu kurz/);
    expect(() => parseTokenAdvertising([])).toThrowError(/zu kurz/);
  });

  it('Batteriewert wird auf 0…100 % geklemmt', () => {
    expect(parseTokenAdvertising([0, 0, 0, 0, 0, 0, 200]).batteryPercent).toBe(100);
    expect(parseTokenAdvertising([0, 0, 0, 0, 0, 0, 255]).batteryPercent).toBe(100);
  });

  it('isTokenMoving: Ruhelage ≈ 1 g (Gesamtgröße), Bewegung/freier Fall ≠ 1 g', () => {
    // Ruhelage: nur X-Achse trägt 1 g (liegend) → |a| ≈ 1 g
    const atRest = parseTokenAdvertising([0x00, 0x40, 0x00, 0x00, 0x00, 0x00, 88]);
    expect(atRest.magnitudeG).toBeCloseTo(1, 3);
    expect(isTokenMoving(atRest)).toBe(false);

    // Beschleunigung: X=1 g, Z≈0,66 g → |a| ≈ 1,2 g > Schwelle
    const accelerating = parseTokenAdvertising([0x00, 0x40, 0x00, 0x00, 0x3d, 0x2a, 88]);
    expect(accelerating.magnitudeG).toBeGreaterThan(1.08);
    expect(isTokenMoving(accelerating)).toBe(true);

    // Freier Fall: X≈0,8 g → |a| < 1 g − Schwelle
    const freeFall = parseTokenAdvertising([0x33, 0x33, 0x00, 0x00, 0x00, 0x00, 88]);
    expect(freeFall.magnitudeG).toBeLessThan(0.92);
    expect(isTokenMoving(freeFall)).toBe(true);
  });

  it('advertisingIntervalMs: Bewegung sendet häufiger als Standby', () => {
    expect(advertisingIntervalMs(true, false)).toBeLessThan(advertisingIntervalMs(false, false));
    expect(advertisingIntervalMs(false, true)).toBeGreaterThan(advertisingIntervalMs(false, false));
  });
});

describe('Fleet – QR-Payload (zeitlich begrenzt)', () => {
  const base = {
    token_id: 'tok-1',
    mac: 'AA:BB:CC:DD:EE:FF',
    name: 'Werkstatt-Token',
    pairing_code: '1234',
    company_id: '0059',
  };

  it('parst einen gültigen QR-Code', () => {
    const payload = parseTokenQr(JSON.stringify(base));
    expect(payload.token_id).toBe('tok-1');
    expect(payload.mac).toBe('AA:BB:CC:DD:EE:FF');
  });

  it('lehnt ungültiges JSON, fehlende Felder und schlechte MACs ab', () => {
    expect(() => parseTokenQr('kein json')).toThrowError(/kein gültiges JSON/);
    expect(() => parseTokenQr(JSON.stringify({ ...base, mac: 'AA:BB:CC' }))).toThrowError(
      /ungültige MAC/,
    );
    expect(() => parseTokenQr(JSON.stringify({ ...base, pairing_code: '' }))).toThrowError(
      /Pflichtfeld „pairing_code" fehlt/,
    );
  });

  it('respektiert die TTL: abgelaufene Codes werden abgelehnt', () => {
    const now = 1_000_000;
    const expired = createTokenQrPayload(base, 60_000, now - 120_000);
    expect(() => parseTokenQr(JSON.stringify(expired), now)).toThrowError(/abgelaufen/);
    const valid = createTokenQrPayload(base, 60_000, now - 30_000);
    expect(parseTokenQr(JSON.stringify(valid), now).token_id).toBe('tok-1');
  });

  it('createTokenQrPayload setzt expires_at gemäß TTL', () => {
    const now = 5_000_000;
    const p = createTokenQrPayload(base, 5 * 60 * 1000, now);
    expect(new Date(p.expires_at!).getTime()).toBe(now + 5 * 60 * 1000);
  });
});

describe('Fleet – Bulk-CSV-Import', () => {
  it('parst gültige Zeilen und validiert jede einzeln', () => {
    const csv = [
      'token_id,mac,name,pairing_code,company_id',
      'tok-1,AA:BB:CC:DD:EE:FF,Alpha,1111,0059',
      'tok-2,11:22:33:44:55:66,Beta,2222,0059',
    ].join('\n');
    const result = parseTokenCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.tokens).toHaveLength(2);
    expect(result.tokens[1].mac).toBe('11:22:33:44:55:66');
    expect(result.tokens[1].company_id).toBe('0059');
  });

  it('default company_id ist 0059; ungültige Zeilen landen in errors mit Zeilennummer', () => {
    const csv = [
      'token_id,mac,name,pairing_code',
      'tok-1,AA:BB:CC:DD:EE:FF,Alpha,1111',
      'tok-2,KEINE_MAC,Beta,2222',
      'tok-3,AA:BB:CC:DD:EE:11,Gamma,',
    ].join('\n');
    const result = parseTokenCsv(csv);
    expect(result.tokens).toHaveLength(1);
    expect(result.tokens[0].company_id).toBe('0059');
    expect(result.errors).toHaveLength(2);
    expect(result.errors.map((e) => e.line)).toEqual([3, 4]);
  });

  it('Kopfzeile ohne Pflichtspalten → ein Fehler, keine Tokens', () => {
    const result = parseTokenCsv('a,b,c\n1,2,3');
    expect(result.tokens).toHaveLength(0);
    expect(result.errors[0].error).toContain('Kopfzeile');
    expect(parseTokenCsv('nur_kopfzeile').errors[0].error).toContain('Kopfzeile + mindestens');
  });
});

describe('Fleet – Polar H10 (Heart Rate 0x2A37)', () => {
  it('parst 8-bit BPM ohne RR-Intervalle (Flags = 0)', () => {
    const hr = parseHeartRateMeasurement([0x00, 0x5a]);
    expect(hr.bpm).toBe(90);
    expect(hr.rrIntervalsS).toHaveLength(0);
  });

  it('parst 16-bit BPM mit Sensor-Contact und RR-Intervallen', () => {
    // Flags: 0x01 (16-bit HR) | 0x04 (contact detected=3→Bits 1-2: 10) | 0x10 (RR)
    // 0x01 | 0x02 | 0x10 = Kontakt „supported, detected“ = Bits (2..3) = 0b11 → 0x06
    const flags = 0x01 | 0x06 | 0x10;
    const rr1 = Math.round(0.8 * 1024); // 800 ms
    const rr2 = Math.round(0.75 * 1024); // 750 ms
    const hr = parseHeartRateMeasurement([
      flags,
      0x5a, 0x00, // 90 bpm (16-bit LE)
      rr1 & 0xff, rr1 >> 8,
      rr2 & 0xff, rr2 >> 8,
    ]);
    expect(hr.bpm).toBe(90);
    expect(hr.sensorContact).toBe('supported-detected');
    expect(hr.rrIntervalsS[0]).toBeCloseTo(0.8, 2);
    expect(hr.rrIntervalsS[1]).toBeCloseTo(0.75, 2);
  });

  it('verweigert zu kurze Messungen', () => {
    expect(() => parseHeartRateMeasurement([0x00])).toThrowError(/zu kurz/);
  });

  it('RMSSD aus RR-Intervallen (reale HRV-Kennzahl)', () => {
    expect(rmssd([])).toBeNull();
    expect(rmssd([1])).toBeNull();
    // Differenzen: ±25 ms → RMSSD = 25 ms
    const rr = [1.0, 1.025, 1.0, 1.025, 1.0];
    expect(rmssd(rr)! * 1000).toBeCloseTo(25, 6);
    // Konstante Folge → RMSSD = 0
    expect(rmssd([1, 1, 1])!).toBeCloseTo(0, 9);
  });
});
