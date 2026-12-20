/**
 * RollerGuard Pro – Öffentliche Abfrageknotenpunkte.
 *
 * Frei zugängliche, key-lose Endpunkte werden ECHT abgefragt (fetch):
 *  - ip-api.com: IP-Geolokalisierung (45 Anfragen/Minute, ohne Key)
 *  - maclookup.app: MAC-OUI-Auflösung (frei, rate-limited)
 * Key-pflichtige Quellen (WiGle, Google Geolocation, OEM-Clouds) melden
 * ehrlich ihre Anforderung. Es werden keine Ergebnisse erfunden: ohne
 * Netz/Antwort gibt es einen Fehlerstatus.
 */

import { getBackendBase } from '../../config/rollerguardBackend';
import { backendIpGeo } from './backendClient';

export interface EndpointCheck {
  id: string;
  name: string;
  url: string;
  requiresKey: boolean;
  reachable: boolean | null; // null = nicht geprüft
  latencyMs: number | null;
  detail: string;
}

export const PUBLIC_ENDPOINTS: Array<Omit<EndpointCheck, 'reachable' | 'latencyMs' | 'detail'>> = [
  { id: 'ip-api', name: 'IP-API.com (IP-Geolokalisierung)', url: 'http://ip-api.com/json/', requiresKey: false },
  { id: 'maclookup', name: 'MacLookup.app (MAC→Hersteller)', url: 'https://api.maclookup.app/v2/macs/', requiresKey: false },
  { id: 'wigle', name: 'WiGle.net (BSSID→GPS)', url: 'https://api.wigle.net/api/v2/network/search', requiresKey: true },
  { id: 'google-geo', name: 'Google Geolocation API', url: 'https://www.googleapis.com/geolocation/v1/geolocate', requiresKey: true },
  { id: 'openchargemap', name: 'Open Charge Map (Ladesäulen)', url: 'https://api.openchargemap.io/v3/poi', requiresKey: true },
  { id: 'netatmo', name: 'Netatmo (Wetterstationen)', url: 'https://api.netatmo.com/api/getpublicdata', requiresKey: true },
];

/**
 * Prüft die Erreichbarkeit der key-losen Endpunkte mit echten
 * HTTP-Anfragen (HEAD/GET, Timeout). Kein Netz → ehrlich nicht erreichbar.
 */
export async function checkEndpoints(timeoutMs = 6000): Promise<EndpointCheck[]> {
  const results: EndpointCheck[] = [];
  for (const def of PUBLIC_ENDPOINTS) {
    if (def.requiresKey) {
      results.push({
        ...def,
        reachable: null,
        latencyMs: null,
        detail: 'API-Schlüssel erforderlich (nicht geprüft)',
      });
      continue;
    }
    const start = performance.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const resp = await fetch(def.url, { method: 'GET', signal: controller.signal, cache: 'no-store' });
      clearTimeout(timer);
      results.push({
        ...def,
        reachable: resp.ok || resp.status === 404 || resp.status === 400,
        latencyMs: Math.round(performance.now() - start),
        detail: resp.ok ? `erreichbar (HTTP ${resp.status})` : `antwortet (HTTP ${resp.status})`,
      });
    } catch (e) {
      results.push({
        ...def,
        reachable: false,
        latencyMs: null,
        detail: `nicht erreichbar: ${e instanceof Error ? e.message : String(e)}`,
      });
    }
  }
  return results;
}

export interface IpGeoResult {
  ok: boolean;
  lat?: number;
  lon?: number;
  city?: string;
  country?: string;
  isp?: string;
  query?: string;
  error?: string;
}

/**
 * Echte IP-Geolokalisierung über ip-api.com (frei, ohne Key).
 * Liefert die ungefähre Position des aktuellen Netz-Ausgangspunkts.
 */
export async function ipGeolocate(timeoutMs = 8000): Promise<IpGeoResult> {
  const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
  if (isHttps) {
    const base = getBackendBase();
    if (base) return backendIpGeo(base, timeoutMs);
    return { ok: false, error: 'ip-api.com ist im HTTPS-Modus nicht sicher erreichbar – bitte Backend-Gateway konfigurieren.' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch('http://ip-api.com/json/?fields=status,lat,lon,city,country,isp,query', { signal: controller.signal, cache: 'no-store' });
    if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` };
    const data = await resp.json();
    if (data.status !== 'success') return { ok: false, error: data.message || 'ip-api meldet Fehler' };
    return { ok: true, lat: data.lat, lon: data.lon, city: data.city, country: data.country, isp: data.isp, query: data.query };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally { clearTimeout(timer); }
}

export interface OuiResult {
  ok: boolean;
  mac?: string;
  company?: string;
  country?: string;
  error?: string;
}

/**
 * Echte MAC-OUI-Auflösung über maclookup.app (frei, rate-limited).
 * Ermittelt den Hardware-Hersteller anhand der ersten 3 MAC-Bytes.
 */
export async function macOuiLookup(mac: string, timeoutMs = 8000): Promise<OuiResult> {
  const clean = mac.trim().toLowerCase();
  if (!/^([0-9a-f]{2}[:.-]){2}[0-9a-f]{2}/.test(clean)) {
    return { ok: false, error: 'Ungültige MAC-Adresse (erwartet z. B. AA:BB:CC:DD:EE:FF)' };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const resp = await fetch(`https://api.maclookup.app/v2/macs/${encodeURIComponent(clean)}`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);
    if (resp.status === 404) {
      return { ok: false, mac: clean, error: 'OUI nicht in der Datenbank (unbekannter Hersteller)' };
    }
    if (!resp.ok) {
      return { ok: false, mac: clean, error: `HTTP ${resp.status}` };
    }
    const data = await resp.json();
    return {
      ok: true,
      mac: data.macPrefix || clean,
      company: data.company || 'unbekannt',
      country: data.country || undefined,
    };
  } catch (e) {
    return { ok: false, mac: clean, error: e instanceof Error ? e.message : String(e) };
  }
}
