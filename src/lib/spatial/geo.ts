/**
 * 88P3dKart – Geo-Transformationen (real, offline-fähig).
 *
 * Für die OSM-Darstellung von BLE-Tokens werden Geo-Koordinaten in ein
 * lokales metrisches System projiziert (Equirectangular-Tangentialebene,
 * auf Betriebsgelände-Skala exakt genug) und umgekehrt. Keine externen
 * Tile-Dienste (Datenschutz: 100 % lokal).
 */

import { Point2D } from './positioning';

export interface GeoPoint {
  lat: number;
  lng: number;
}

const METERS_PER_DEG_LAT = 111320;

export function metersPerDegLng(lat: number): number {
  return METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);
}

/** Geo → lokale Meter-Koordinaten relativ zum Ursprung. */
export function geoToLocalMeters(origin: GeoPoint, point: GeoPoint): Point2D {
  return {
    x: (point.lng - origin.lng) * metersPerDegLng(origin.lat),
    y: (point.lat - origin.lat) * METERS_PER_DEG_LAT,
  };
}

/** Lokale Meter-Koordinaten → Geo. */
export function localMetersToGeo(origin: GeoPoint, local: Point2D): GeoPoint {
  return {
    lat: origin.lat + local.y / METERS_PER_DEG_LAT,
    lng: origin.lng + local.x / metersPerDegLng(origin.lat),
  };
}

export interface GatewayReading extends GeoPoint {
  gatewayId: string;
  rssi: number;
  timestamp: number;
}

/**
 * Gewichteter Zentroid über Geo-Koordinaten (Weighted Centroid
 * Localization auf Breiten-/Längengraden, inverse Distanz-Gewichtung).
 */
export function geoWeightedCentroid(
  readings: Array<{ lat: number; lng: number; distance: number }>,
  epsilon = 0.1,
): GeoPoint | null {
  if (readings.length === 0) return null;
  let wSum = 0;
  let latSum = 0;
  let lngSum = 0;
  for (const r of readings) {
    const w = 1 / (Math.max(0, r.distance) + epsilon);
    wSum += w;
    latSum += w * r.lat;
    lngSum += w * r.lng;
  }
  if (wSum === 0) return null;
  return { lat: latSum / wSum, lng: lngSum / wSum };
}

/** Web-Mercator-Projektion (OSM-Tile-Mathematik, echte Formeln). */
export function webMercator(lat: number, lng: number): { x: number; y: number } {
  const R = 6378137;
  const x = R * ((lng * Math.PI) / 180);
  const y = R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  return { x, y };
}

/** OSM-Tile-Koordinaten für Zoom-Level (nur Mathematik, kein Tile-Abruf). */
export function osmTileXY(lat: number, lng: number, zoom: number): { tileX: number; tileY: number } {
  const n = Math.pow(2, zoom);
  const tileX = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const tileY = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return { tileX, tileY };
}
