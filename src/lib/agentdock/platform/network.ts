/**
 * AgentDock Plattform-Netzwerk — echte Zustands- und Erreichbarkeitsdaten.
 *
 * - Capacitor-Plugin @capacitor/network (echter Verbindungsstatus in der APK)
 * - navigator.onLine / navigator.connection (Netzwerk-Information-API)
 * - realPing(): echte HTTP-Erreichbarkeit + RTT über fetch
 *
 * SSID-Enumeration und WLAN-Verbindungswechsel sind Browser-seitig nicht
 * möglich und werden ehrlich als native Anforderung gemeldet.
 */

export interface RealNetworkStatus {
  online: boolean;
  connected: boolean;
  connectionType: string;
  effectiveType?: string;
  downlinkMbps?: number;
  rttMs?: number;
  source: 'capacitor' | 'navigator' | 'unbekannt';
}

export async function realNetworkStatus(): Promise<RealNetworkStatus> {
  // 1) Capacitor-Plugin (läuft in der APK nativ)
  try {
    const { Network } = await import('@capacitor/network');
    const status = await Network.getStatus();
    return {
      online: status.connected,
      connected: status.connected,
      connectionType: status.connectionType ?? 'unbekannt',
      source: 'capacitor',
    };
  } catch {
    // Plugin nicht verfügbar (reiner Browser oder Import-Fehler) → weiter.
  }

  // 2) Browser-APIs
  if (typeof navigator !== 'undefined') {
    const conn: any = (navigator as any).connection;
    const online = Boolean((navigator as any).onLine);
    return {
      online,
      connected: online,
      connectionType: conn?.type ?? 'unbekannt',
      effectiveType: conn?.effectiveType,
      downlinkMbps: typeof conn?.downlink === 'number' ? conn.downlink : undefined,
      rttMs: typeof conn?.rtt === 'number' ? conn.rtt : undefined,
      source: 'navigator',
    };
  }

  return {
    online: false,
    connected: false,
    connectionType: 'unbekannt',
    source: 'unbekannt',
  };
}

export interface PingResult {
  host: string;
  reachable: boolean;
  rttMs: number | null;
  detail: string;
}

/** Echte HTTP-Erreichbarkeitsprüfung mit RTT-Messung. */
export async function realPing(host: string, timeoutMs = 6000): Promise<PingResult> {
  if (typeof fetch !== 'function' || typeof performance === 'undefined') {
    return { host, reachable: false, rttMs: null, detail: 'fetch/performance nicht verfügbar' };
  }
  const url = /^https?:\/\//.test(host) ? host : `https://${host}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = performance.now();
  try {
    await fetch(url, { mode: 'no-cors', cache: 'no-store', signal: controller.signal });
    const rtt = Math.round(performance.now() - t0);
    return { host, reachable: true, rttMs: rtt, detail: 'HTTP-Antwort erhalten' };
  } catch (e: any) {
    const aborted = e?.name === 'AbortError';
    return {
      host,
      reachable: false,
      rttMs: null,
      detail: aborted ? `Zeitüberschreitung nach ${timeoutMs} ms` : String(e?.message ?? e),
    };
  } finally {
    clearTimeout(timer);
  }
}
