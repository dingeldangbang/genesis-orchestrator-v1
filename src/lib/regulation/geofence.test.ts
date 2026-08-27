import { afterEach, describe, expect, it } from 'vitest';
import {
  GeofenceCheck,
  Premises,
  checkPremises,
  getCurrentPosition,
  haversineMeters,
  isInsidePremises,
} from './geofence';

const BRANDENBURGER_TOR = { lat: 52.51627, lng: 13.3777 };
const FERNSEHTURM = { lat: 52.5208, lng: 13.40944 };

/** Installiert einen gefäkten Geolocation-Service (jsdom hat keinen). */
function stubGeolocation(
  handler: (success: (p: any) => void, error: (e: any) => void) => void,
): void {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: handler },
  });
}

function removeGeolocation(): void {
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined });
}

function positionAt(lat: number, lng: number, accuracyM = 10): (s: any, e: any) => void {
  return (success) =>
    success({
      coords: { latitude: lat, longitude: lng, accuracy: accuracyM },
      timestamp: Date.now(),
    });
}

function premises(center = BRANDENBURGER_TOR, radiusM = 250): Premises {
  return {
    id: 'prem_test',
    name: 'Werk Berlin',
    center,
    radiusM,
    configuredAt: new Date().toISOString(),
    configuredBy: 'test',
  };
}

afterEach(removeGeolocation);

describe('Regelwerk – Geofence (Haversine)', () => {
  it('identische Punkte haben Distanz 0', () => {
    expect(haversineMeters(BRANDENBURGER_TOR, BRANDENBURGER_TOR)).toBeCloseTo(0, 6);
  });

  it('1° Breitengrad entspricht ~111,19 km (Kugelmodell R=6371 km)', () => {
    const d = haversineMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });
    expect(d).toBeGreaterThan(111000);
    expect(d).toBeLessThan(111300);
  });

  it('1° Längengrad am Äquator entspricht ~111,19 km', () => {
    const d = haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 });
    expect(d).toBeGreaterThan(111000);
    expect(d).toBeLessThan(111300);
  });

  it('Längengrad schrumpft mit dem Breitengrad (Kosinus-Verhalten)', () => {
    const equator = haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 });
    const berlin = haversineMeters({ lat: 52.5, lng: 0 }, { lat: 52.5, lng: 1 });
    expect(berlin).toBeLessThan(equator * 0.7);
  });

  it('Brandenburger Tor ↔ Berliner Fernsehturm ≈ 2,2 km', () => {
    const d = haversineMeters(BRANDENBURGER_TOR, FERNSEHTURM);
    expect(d).toBeGreaterThan(2000);
    expect(d).toBeLessThan(2400);
  });

  it('isInsidePremises: Zentrum ja, 1° entfernt nein', () => {
    expect(isInsidePremises(BRANDENBURGER_TOR, premises())).toBe(true);
    expect(isInsidePremises({ lat: 53.5, lng: 13.37 }, premises())).toBe(false);
  });
});

describe('Regelwerk – Geofence (fail-closed Prüfungen)', () => {
  it('getCurrentPosition ohne Geolocation-API schlägt ehrlich fehl', async () => {
    removeGeolocation();
    await expect(getCurrentPosition()).rejects.toThrowError(
      'Geolocation-API in dieser Laufzeit nicht verfügbar',
    );
  });

  it('checkPremises ohne konfiguriertes Gelände verweigert (fail-closed)', async () => {
    const result = await checkPremises(null);
    expect(result.ok).toBe(false);
    expect(result.detail).toContain('Kein Betriebsgelände konfiguriert');
  });

  it('verweigerte Standortberechtigung → Zugriff verweigert', async () => {
    stubGeolocation((_s, error) => error({ code: 1, message: 'denied' }));
    const result: GeofenceCheck = await checkPremises(premises());
    expect(result.ok).toBe(false);
    expect(result.detail).toContain('Standortberechtigung verweigert');
  });

  it('ungenauer Fix (±Accuracy > Radius) wird abgelehnt, trotz Position im Gelände', async () => {
    stubGeolocation(positionAt(BRANDENBURGER_TOR.lat, BRANDENBURGER_TOR.lng, 5000));
    const result = await checkPremises(premises(BRANDENBURGER_TOR, 250));
    expect(result.ok).toBe(false);
    expect(result.detail).toContain('Positionsungenauigkeit');
  });

  it('Position außerhalb des Geländes wird abgelehnt', async () => {
    stubGeolocation(positionAt(FERNSEHTURM.lat, FERNSEHTURM.lng, 10));
    const result = await checkPremises(premises(BRANDENBURGER_TOR, 250));
    expect(result.ok).toBe(false);
    expect(result.detail).toContain('Außerhalb des Betriebsgeländes');
    expect(result.distanceM).toBeGreaterThan(2000);
  });

  it('Position innerhalb des Geländes wird akzeptiert (inkl. Fix-Daten)', async () => {
    stubGeolocation(positionAt(BRANDENBURGER_TOR.lat + 0.0005, BRANDENBURGER_TOR.lng, 10));
    const result = await checkPremises(premises(BRANDENBURGER_TOR, 250));
    expect(result.ok).toBe(true);
    expect(result.detail).toContain('Werk Berlin');
    expect(result.fix?.source).toBe('geolocation-api');
    expect(result.fix?.accuracyM).toBe(10);
  });
});
