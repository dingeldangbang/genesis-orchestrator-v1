/**
 * RollerGuard Pro – Such-Engine.
 *
 * Führt die lokal verfügbaren Quellen ECHT aus (GPS, BLE-Geräte,
 * Netzwerk-Status) und liefert ehrliche Ergebnisse. Quellen ohne
 * Verfügbarkeit werden nicht simuliert, sondern mit ihrer Anforderung
 * gemeldet.
 */

import { ROLLERGUARD_SOURCES, detectSourceAvailability } from './sources';
import { recursiveLearner } from './learning';

export interface SourceResult {
  sourceId: string;
  found: boolean;
  lat?: number;
  lng?: number;
  accuracyM?: number;
  detail: string;
  timestamp: string;
}

export interface SearchTarget {
  id: string;
  shortName: string;
  mac?: string;
}

/** GPS: echte Positionsbestimmung des Geräts. */
async function searchGps(timeoutMs = 10000): Promise<SourceResult> {
  const base = { sourceId: 'gps', timestamp: new Date().toISOString() };
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { ...base, found: false, detail: 'Geolocation nicht verfügbar' };
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          ...base,
          found: true,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
          detail: `GPS-Position (±${Math.round(pos.coords.accuracy)} m)`,
        }),
      (err) =>
        resolve({
          ...base,
          found: false,
          detail: `GPS-Fehler: ${err.message || 'Position nicht bestimmbar'}`,
        }),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15000 },
    );
  });
}

/** BLE: echte Liste gekoppelter Geräte; Ziel wird per Name/ID gematcht. */
async function searchBle(target: SearchTarget): Promise<SourceResult> {
  const base = { sourceId: 'ble', timestamp: new Date().toISOString() };
  const nav: any = typeof navigator !== 'undefined' ? navigator : {};
  if (!nav.bluetooth || typeof nav.bluetooth.getDevices !== 'function') {
    return { ...base, found: false, detail: 'Web Bluetooth nicht verfügbar' };
  }
  try {
    const devices: any[] = await nav.bluetooth.getDevices();
    const needle = `${target.shortName} ${target.mac ?? ''} ${target.id}`.toLowerCase();
    const hit = devices.find(
      (d) =>
        (d.name && needle.includes(d.name.toLowerCase())) ||
        (d.id && needle.includes(String(d.id).toLowerCase())),
    );
    if (hit) {
      return { ...base, found: true, accuracyM: 2, detail: `BLE-Gerät gekoppelt: ${hit.name || hit.id}` };
    }
    return {
      ...base,
      found: false,
      detail: `${devices.length} BLE-Gerät(e) gekoppelt – Ziel nicht darunter`,
    };
  } catch (e) {
    return { ...base, found: false, detail: `BLE-Fehler: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** Netzwerk-Status: echte Verbindungsinformationen. */
async function searchWifiProbe(): Promise<SourceResult> {
  const base = { sourceId: 'wifi-probe', timestamp: new Date().toISOString() };
  const nav: any = typeof navigator !== 'undefined' ? navigator : {};
  const online = typeof nav.onLine === 'boolean' ? nav.onLine : undefined;
  const conn = nav.connection;
  const detailParts: string[] = [];
  if (online !== undefined) detailParts.push(online ? 'online' : 'offline');
  if (conn?.type) detailParts.push(`Typ: ${conn.type}`);
  if (conn?.effectiveType) detailParts.push(`effektiv: ${conn.effectiveType}`);
  return {
    ...base,
    found: online === true,
    detail: detailParts.length > 0 ? detailParts.join(', ') : 'Keine Netzwerk-Informationen',
  };
}

export interface ComprehensiveSearchResult {
  targetId: string;
  found: boolean;
  bestLocation: SourceResult | null;
  allSources: SourceResult[];
  sourcesChecked: string[];
  timestamp: string;
}

/**
 * Wählt das beste Ergebnis: kleinste Genauigkeitsangabe gewinnt
 * (Gewichte aus dem rekursiven Lerner).
 */
export function selectBestResult(
  results: SourceResult[],
  weights: Map<string, number> = new Map(),
): SourceResult | null {
  let best: SourceResult | null = null;
  let bestScore = Infinity;
  for (const r of results) {
    if (!r.found) continue;
    const accuracy = r.accuracyM ?? 100;
    const weight = weights.get(r.sourceId) ?? 1;
    const score = accuracy / Math.max(0.1, weight);
    if (score < bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return best;
}

/**
 * Umfassende Suche über alle lokal verfügbaren Quellen (echt).
 * Nicht verfügbare Quellen werden mit ihrer Anforderung gemeldet.
 */
export async function comprehensiveSearch(target: SearchTarget): Promise<ComprehensiveSearchResult> {
  const availability = detectSourceAvailability();
  const availableIds = new Set(availability.filter((a) => a.available).map((a) => a.sourceId));
  const sourceById = new Map(ROLLERGUARD_SOURCES.map((s) => [s.id, s]));

  const results: SourceResult[] = [];
  const checked: string[] = [];

  // Lokal verfügbare Quellen real ausführen
  for (const id of availableIds) {
    const def = sourceById.get(id);
    if (!def) continue;
    checked.push(id);
    try {
      if (id === 'gps') results.push(await searchGps());
      else if (id === 'ble') results.push(await searchBle(target));
      else if (id === 'wifi-probe') results.push(await searchWifiProbe());
      else {
        results.push({
          sourceId: id,
          found: false,
          detail: `${def.name}: Ausführung über UI/Pairing (keine Hintergrund-Abfrage im WebView)`,
          timestamp: new Date().toISOString(),
        });
      }
    } catch (e) {
      results.push({
        sourceId: id,
        found: false,
        detail: `Fehler: ${e instanceof Error ? e.message : String(e)}`,
        timestamp: new Date().toISOString(),
      });
    }
  }

  // Nicht verfügbare Quellen ehrlich melden
  for (const a of availability) {
    if (a.available) continue;
    results.push({
      sourceId: a.sourceId,
      found: false,
      detail: a.reason,
      timestamp: new Date().toISOString(),
    });
  }

  const best = selectBestResult(results, recursiveLearner.weightMap());
  return {
    targetId: target.id,
    found: best !== null,
    bestLocation: best,
    allSources: results,
    sourcesChecked: checked,
    timestamp: new Date().toISOString(),
  };
}
