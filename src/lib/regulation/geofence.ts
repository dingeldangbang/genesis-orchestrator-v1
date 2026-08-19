/**
 * Regelwerk – Betriebsgelände-Beschränkung (Geofence, real).
 *
 * Das Honeywell CT45P (EDM-Gerät) ist in der Benutzung stark
 * reglementiert: Nutzung NUR auf dem Betriebsgelände, darüber hinaus
 * nicht möglich. Umsetzung mit echten Positionsdaten
 * (navigator.geolocation) — ohne Positionsquelle wird der Zugriff
 * fail-closed verweigert (keine Simulation).
 */

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Premises {
  id: string;
  name: string;
  center: GeoPoint;
  radiusM: number;
  configuredAt: string;
  configuredBy: string;
}

export interface PositionFix {
  lat: number;
  lng: number;
  accuracyM: number;
  timestamp: number;
  source: 'geolocation-api';
}

/** Haversine-Distanz in Metern (echte Geodäsie auf Kugelmodell). */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function isInsidePremises(pos: GeoPoint, premises: Premises): boolean {
  return haversineMeters(pos, premises.center) <= premises.radiusM;
}

/**
 * Echte Positionsbestimmung über die Geolocation-API.
 * Schlägt ehrlich fehl (keine Berechtigung, kein Fix, Timeout) —
 * der Gatekeeper wertet das als Verweigerung (fail-closed).
 */
export function getCurrentPosition(timeoutMs = 12000): Promise<PositionFix> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation-API in dieser Laufzeit nicht verfügbar'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracyM: p.coords.accuracy,
          timestamp: p.timestamp,
          source: 'geolocation-api',
        }),
      (err) => {
        const reason =
          err.code === 1
            ? 'Standortberechtigung verweigert'
            : err.code === 2
              ? 'Standort nicht bestimmbar (kein GPS/Netz-Fix)'
              : 'Zeitüberschreitung bei der Standortbestimmung';
        reject(new Error(reason));
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    );
  });
}

export interface GeofenceCheck {
  ok: boolean;
  detail: string;
  distanceM?: number;
  fix?: PositionFix;
}

/**
 * Vollständige Geofence-Prüfung mit echter Position.
 * Genauigkeits-Abschlag: unsichere Fixes (> radius) werden abgelehnt.
 */
export async function checkPremises(premises: Premises | null): Promise<GeofenceCheck> {
  if (!premises) {
    return {
      ok: false,
      detail: 'Kein Betriebsgelände konfiguriert – Erstkonfiguration durch einen Berechtigten erforderlich.',
    };
  }
  try {
    const fix = await getCurrentPosition();
    const distanceM = haversineMeters(fix, premises.center);
    if (fix.accuracyM > premises.radiusM) {
      return {
        ok: false,
        detail: `Positionsungenauigkeit ±${Math.round(fix.accuracyM)} m übersteigt Geländeradius ${premises.radiusM} m – Zugriff fail-closed verweigert.`,
        distanceM,
        fix,
      };
    }
    if (distanceM <= premises.radiusM) {
      return {
        ok: true,
        detail: `Auf dem Betriebsgelände „${premises.name}" (${Math.round(distanceM)} m vom Zentrum, Genauigkeit ±${Math.round(fix.accuracyM)} m).`,
        distanceM,
        fix,
      };
    }
    return {
      ok: false,
      detail: `Außerhalb des Betriebsgeländes: ${Math.round(distanceM)} m vom Zentrum entfernt (erlaubt: ${premises.radiusM} m). Nutzung außerhalb ist nicht möglich.`,
      distanceM,
      fix,
    };
  } catch (e) {
    return {
      ok: false,
      detail: `Standortnachweis fehlgeschlagen: ${e instanceof Error ? e.message : String(e)} – Zugriff fail-closed verweigert.`,
    };
  }
}
