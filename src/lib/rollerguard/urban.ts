/**
 * RollerGuard Pro – Urbane Infrastruktur-Integration (Urban/Urban+ Agent).
 *
 * Bildet die städtischen Abfrageknoten ab (ÖPNV, Bibliotheken/Unis,
 * Einkaufszentren, smarte Ampeln, öffentliche Gebäude, Ladesäulen,
 * Laternen, Paketstationen, Wetterstationen, Maritim/Aviation) mit ihren
 * passiven Quellen (WiGle, MacLookup, Apple/Google-Crowdsourcing,
 * SNMP-Scanner, CKAN Open Data, Open Charge Map, Netatmo, RTL-SDR).
 *
 * Ehrlichkeits-Prinzip: Nur was im WebView real läuft (RSSI-
 * Triangulations-Berechnung, Brotkrumen-Speicher, CKAN-Portal-Abruf ohne
 * Key, OUI-Auflösung) wird ausgeführt. Alles andere meldet seine echte
 * Anforderung (API-Key, native Brücke, Hardware) – keine erfundenen
 * Sichtungen oder Standorte.
 */

import { macOuiLookup } from './endpoints';

export type UrbanRequirement = 'browser' | 'api-key' | 'native' | 'hardware';

export interface UrbanSourceDef {
  id: string;
  name: string;
  infrastructure: string;
  /** Passive Quellen laut Architektur (Diagramm URBANE/ERWEITERTE URBANE) */
  passiveSources: string[];
  method: string;
  accuracyM: number;
  requirement: UrbanRequirement;
  requirementDetail: string;
}

export const URBAN_SOURCES: UrbanSourceDef[] = [
  {
    id: 'oepnv',
    name: '🚌 ÖPNV (Busse/Bahnen)',
    infrastructure: 'WLAN-Hotspots + Haltestellen-Beacons',
    passiveSources: ['WiGle.net (BSSID→GPS)', 'Apple/Google Crowdsourcing', 'BLE Beacons'],
    method: 'BSSID-Katalog der eigenen Linie + WiGle-Auflösung',
    accuracyM: 20,
    requirement: 'api-key',
    requirementDetail: 'WiGle-API-Schlüssel für BSSID→GPS erforderlich',
  },
  {
    id: 'bibliotheken',
    name: '📚 Bibliotheken/Unis',
    infrastructure: 'Eduroam-Netzwerk',
    passiveSources: ['SNMP-Scanner (ARP/MAC-Tabellen)', 'WiFi Probe Requests'],
    method: 'SNMP-Switch-Abfrage / Probe-Monitoring',
    accuracyM: 2,
    requirement: 'native',
    requirementDetail: 'SNMP/Probe-Monitor-Mode erfordert native Brücke bzw. Netz-Zugang',
  },
  {
    id: 'einkaufszentren',
    name: '🏬 Einkaufszentren',
    infrastructure: 'iBeacons/Eddystone',
    passiveSources: ['BLE Beacons', 'WiGle.net', 'Apple/Google Crowdsourcing'],
    method: 'RSSI-Triangulation über registrierte Beacons (Berechnung läuft real im Gerät)',
    accuracyM: 2.5,
    requirement: 'browser',
    requirementDetail: 'Triangulations-Berechnung real im Gerät; Beacon-Erfassung über BLE/native Brücke',
  },
  {
    id: 'ampeln',
    name: '🚦 Smarte Ampeln',
    infrastructure: 'Verkehrssensoren (Bluetooth Travel Time)',
    passiveSources: ['Verkehrs-OpenData', 'DIY-Brotkrumen über öffentliche Hotspots'],
    method: 'OpenData-Abfrage / eigene Brotkrumen-Spur',
    accuracyM: 50,
    requirement: 'api-key',
    requirementDetail: 'Verkehrs-OpenData/CKAN-Portal der Stadt erforderlich (Brotkrumen laufen real)',
  },
  {
    id: 'gebaeude',
    name: '🏛️ Öffentliche Gebäude',
    infrastructure: 'SNMP/APIs',
    passiveSources: ['SNMP-Scanner (MAC-Tabellen)', 'MAC-Listen'],
    method: 'SNMP-Bridge-Tabelle + Port/VLAN-Grundrisszuordnung',
    accuracyM: 1,
    requirement: 'native',
    requirementDetail: 'SNMP-Zugang erfordert native Brücke bzw. Netz-Zugang',
  },
  {
    id: 'ladesaeulen',
    name: '⛽ Tankstellen/E-Ladesäulen',
    infrastructure: 'Lade-Infrastruktur',
    passiveSources: ['Open Charge Map API', 'BLE-Beacons der Betreiber'],
    method: 'Stations-API + Beacon-Erfassung',
    accuracyM: 20,
    requirement: 'api-key',
    requirementDetail: 'Open-Charge-Map-API-Schlüssel erforderlich',
  },
  {
    id: 'laternen',
    name: '💡 Smarte Laternen',
    infrastructure: 'IoT-Sensoren (Smart City)',
    passiveSources: ['CKAN Open Data', 'DIY BSSID-Logging'],
    method: 'Open-Data-Sensorabruf / eigene BSSID-Logik',
    accuracyM: 15,
    requirement: 'api-key',
    requirementDetail: 'CKAN-Portal der Stadt erforderlich (keylose Portale laufen real, siehe CKAN-Abruf)',
  },
  {
    id: 'paketstationen',
    name: '📦 Paketstationen',
    infrastructure: 'Logistik-Hubs',
    passiveSources: ['DHL/Post APIs', 'BLE-Beacons (Packstation/Locker)'],
    method: 'Stations-API + Beacon-Namensmuster',
    accuracyM: 5,
    requirement: 'api-key',
    requirementDetail: 'DHL/Amazon-API-Schlüssel erforderlich',
  },
  {
    id: 'wetter',
    name: '🌤️ Wetterstationen',
    infrastructure: 'Umwelt-Messnetze',
    passiveSources: ['Netatmo Weathermap', 'Luftdaten/Sensor.Community'],
    method: 'Stations-API (UPnP/mDNS lokal)',
    accuracyM: 10,
    requirement: 'api-key',
    requirementDetail: 'Netatmo-API-Zugang erforderlich; lokale mDNS-Erkennung erfordert native Brücke',
  },
  {
    id: 'maritim',
    name: '🚢 Maritime/✈️ Aviation',
    infrastructure: 'AIS (161,975 MHz) / ADS-B (1090 MHz)',
    passiveSources: ['RTL-SDR (AIS/ADS-B-Decoder)'],
    method: 'SDR-Empfang + Dekodierung',
    accuracyM: 50,
    requirement: 'hardware',
    requirementDetail: 'RTL-SDR-Hardware (oder AIS/ADS-B-Feed-Zugang) erforderlich',
  },
  {
    id: 'ckan',
    name: '🗂️ CKAN Open Data',
    infrastructure: 'Smart-City-Portale (keylos)',
    passiveSources: ['CKAN Action API (package_search)'],
    method: 'Echter HTTP-Abruf eines frei konfigurierbaren Portals',
    accuracyM: 15,
    requirement: 'browser',
    requirementDetail: 'Läuft real im Gerät (fetch auf konfiguriertes Portal, ohne Key)',
  },
];

export const URBAN_REQUIREMENT_LABELS: Record<UrbanRequirement, string> = {
  browser: 'läuft real im Gerät',
  'api-key': 'API-Schlüssel erforderlich',
  native: 'native Brücke erforderlich',
  hardware: 'dedizierte Hardware erforderlich',
};

export interface UrbanSourceStatus extends UrbanSourceDef {
  available: boolean;
  statusLabel: string;
}

/** Ehrliche Statusliste aller urbanen Quellen für das Dashboard. */
export function urbanSourceStatus(): UrbanSourceStatus[] {
  return URBAN_SOURCES.map((def) => {
    const available =
      def.requirement === 'browser' && typeof fetch === 'function';
    return {
      ...def,
      available,
      statusLabel: available
        ? 'verfügbar (real abrufbar)'
        : URBAN_REQUIREMENT_LABELS[def.requirement],
    };
  });
}

/* ── RSSI→Distanz & Triangulation (echte Berechnung) ───────────────── */

/** Free Space Path Loss: Distanz in Metern aus RSSI (n=2, txPower=-59 dBm). */
export function rssiToDistance(rssi: number, txPower = -59): number {
  const n = 2.0;
  const distance = 10 ** ((txPower - rssi) / (10 * n));
  return Number(distance.toFixed(2));
}

export interface BeaconSighting {
  lat: number;
  lng: number;
  rssi: number;
  label?: string;
}

export interface TriangulationResult {
  ok: boolean;
  lat?: number;
  lng?: number;
  /** Geschätzte Genauigkeit (gewichtete mittlere Distanz) in Metern */
  estimatedAccuracyM?: number;
  sightingsUsed: number;
  detail: string;
}

/**
 * Gewichtete Centroid-Triangulation aus vom Nutzer bestätigten Beacon-
 * Sichtungen (Gewicht 1/(d+0.1) aus RSSI-Distanz). Reine Berechnung auf
 * echten Eingaben – es wird nichts extrapoliert oder erfunden.
 */
export function triangulateBeacons(sightings: BeaconSighting[]): TriangulationResult {
  if (sightings.length === 0) {
    return { ok: false, sightingsUsed: 0, detail: 'Keine Sichtungen übergeben' };
  }
  if (sightings.length === 1) {
    const s = sightings[0];
    return {
      ok: true,
      lat: s.lat,
      lng: s.lng,
      estimatedAccuracyM: rssiToDistance(s.rssi),
      sightingsUsed: 1,
      detail: 'Einzelsichtung: Position des Beacons mit RSSI-Distanz als Radius',
    };
  }
  let totalWeight = 0;
  let latAcc = 0;
  let lngAcc = 0;
  let distAcc = 0;
  for (const s of sightings) {
    const d = rssiToDistance(s.rssi);
    const w = 1 / (d + 0.1);
    totalWeight += w;
    latAcc += s.lat * w;
    lngAcc += s.lng * w;
    distAcc += d * w;
  }
  const lat = latAcc / totalWeight;
  const lng = lngAcc / totalWeight;
  return {
    ok: true,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    estimatedAccuracyM: Number((distAcc / totalWeight).toFixed(2)),
    sightingsUsed: sightings.length,
    detail: `Gewichtete Centroid-Triangulation über ${sightings.length} Sichtungen`,
  };
}

/* ── Digitale Brotkrumen-Spur (persistiert) ────────────────────────── */

const TRAIL_KEY = 'rollerguard.urban.trail';

export interface Breadcrumb {
  bssid: string;
  label: string;
  time: string;
}

function loadTrail(): Breadcrumb[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(TRAIL_KEY);
    return raw === null ? [] : (JSON.parse(raw) as Breadcrumb[]);
  } catch {
    return [];
  }
}

function saveTrail(trail: Breadcrumb[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(TRAIL_KEY, JSON.stringify(trail.slice(-100)));
  } catch {
    /* ignorieren */
  }
}

/** Speichert eine bestätigte BSSID-Sichtung als Brotkrume (z.B. ESP32-Log). */
export function recordBreadcrumb(bssid: string, label: string): Breadcrumb {
  const crumb: Breadcrumb = {
    bssid: bssid.trim().toUpperCase(),
    label: label.trim(),
    time: new Date().toISOString(),
  };
  const trail = loadTrail();
  trail.push(crumb);
  saveTrail(trail);
  return crumb;
}

export function listTrail(): Breadcrumb[] {
  return loadTrail();
}

export function clearTrail(): void {
  saveTrail([]);
}

export interface ResolvedBreadcrumb extends Breadcrumb {
  vendor?: string;
  gps?: string;
  detail: string;
}

/**
 * Löst die Brotkrumen-Spur ehrlich auf: OUI→Hersteller über die keylose
 * MacLookup-API (echt), GPS-Auflösung der BSSID über WiGle meldet die
 * Key-Anforderung (kein erfundener Standort).
 */
export async function resolveTrail(): Promise<ResolvedBreadcrumb[]> {
  const out: ResolvedBreadcrumb[] = [];
  for (const crumb of loadTrail()) {
    const oui = await macOuiLookup(crumb.bssid);
    out.push({
      ...crumb,
      vendor: oui.ok ? oui.company : undefined,
      gps: undefined,
      detail: oui.ok
        ? `Hersteller: ${oui.company ?? 'unbekannt'} – WiGle-GPS: API-Schlüssel erforderlich`
        : `OUI-Abruf fehlgeschlagen (${oui.error ?? 'Fehler'}) – WiGle-GPS: API-Schlüssel erforderlich`,
    });
  }
  return out;
}

/* ── CKAN Open Data (echter keyloser Abruf) ────────────────────────── */

export interface CkanQueryResult {
  ok: boolean;
  portal?: string;
  count?: number;
  datasets?: Array<{ name: string; title: string }>;
  error?: string;
}

/**
 * Echte package_search-Anfrage an ein frei konfigurierbares CKAN-Open-
 * Data-Portal (viele Portale ohne Key nutzbar). Ohne Netz/Portal: ehrlicher
 * Fehlerstatus.
 */
export async function queryCkanPortal(
  portalBaseUrl: string,
  query: string,
  limit = 5,
  timeoutMs = 8000,
): Promise<CkanQueryResult> {
  const base = portalBaseUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) {
    return { ok: false, error: 'Ungültige Portal-URL (http/https erforderlich)' };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const url = `${base}/api/3/action/package_search?q=${encodeURIComponent(query)}&rows=${limit}`;
    const resp = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    clearTimeout(timer);
    if (!resp.ok) {
      return { ok: false, portal: base, error: `HTTP ${resp.status}` };
    }
    const data = await resp.json();
    if (data?.success !== true || !data?.result) {
      return { ok: false, portal: base, error: 'CKAN meldet keinen Erfolg' };
    }
    const results = Array.isArray(data.result.results) ? data.result.results : [];
    return {
      ok: true,
      portal: base,
      count: Number(data.result.count ?? results.length),
      datasets: results
        .slice(0, limit)
        .map((r: any) => ({ name: String(r?.name ?? ''), title: String(r?.title ?? r?.name ?? '') })),
    };
  } catch (e) {
    return { ok: false, portal: base, error: e instanceof Error ? e.message : String(e) };
  }
}
