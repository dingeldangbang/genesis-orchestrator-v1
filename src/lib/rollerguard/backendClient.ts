/**
 * RollerGuard-Backend-Client — Anbindung an das FastAPI-Backend
 * (`rollerguard-backend/`). Ehrliche Verfügbarkeit: ohne erreichbares
 * Backend ist der Status `offline` — es werden keine Antworten erfunden.
 *
 * Endpunkte (siehe rollerguard-backend/services/endpoints.py):
 *   GET  /api/hardware   Hardware-Status aller Quellen
 *   POST /api/search     Suche über alle verfügbaren Quellen
 *   POST /api/action     Aktion auf Zielgerät
 *   GET  /api/logs       Log-Trace
 *   GET/POST /api/whitelist
 *   WS   /ws/agent       Echtzeit-Kommandos
 */
import { backendAgentWsUrl, getBackendBase } from '../../config/rollerguardBackend';

export type BackendState = 'unconfigured' | 'checking' | 'online' | 'offline';

export interface BackendStatus {
  state: BackendState;
  detail: string;
  latencyMs: number | null;
  base: string;
}

const NO_BACKEND: BackendStatus = {
  state: 'unconfigured',
  detail: 'Keine Backend-URL konfiguriert',
  latencyMs: null,
  base: '',
};

/** Ermittelt den ehrlichen Backend-Status (echter HTTP-Request, Timeout). */
export async function checkBackend(base: string = getBackendBase(), timeoutMs = 4000): Promise<BackendStatus> {
  if (!base) return { ...NO_BACKEND, base };
  const start = performance.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const resp = await fetch(`${base}/api/hardware`, { signal: controller.signal, cache: 'no-store' });
    clearTimeout(timer);
    const latencyMs = Math.round(performance.now() - start);
    if (!resp.ok) {
      return { state: 'offline', detail: `antwortet, aber HTTP ${resp.status}`, latencyMs, base };
    }
    return { state: 'online', detail: 'Backend erreichbar (FastAPI)', latencyMs, base };
  } catch (e) {
    const latencyMs = Math.round(performance.now() - start);
    return {
      state: 'offline',
      detail: e instanceof Error ? `nicht erreichbar: ${e.message}` : 'nicht erreichbar',
      latencyMs,
      base,
    };
  }
}

export interface BackendSearchResult {
  ok: boolean;
  latencyMs: number | null;
  payload?: unknown;
  error?: string;
}

/** POST /api/search — ehrlicher Fehler, wenn kein Backend da ist. */
export async function backendSearch(
  mac: string,
  base: string = getBackendBase(),
  timeoutMs = 8000,
  token = '',
): Promise<BackendSearchResult> {
  if (!base) return { ok: false, latencyMs: null, error: 'Kein Backend konfiguriert' };
  const start = performance.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const resp = await fetch(`${base}/api/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ device_id: mac }),
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);
    const latencyMs = Math.round(performance.now() - start);
    if (!resp.ok) {
      return { ok: false, latencyMs, error: `HTTP ${resp.status}` };
    }
    return { ok: true, latencyMs, payload: await resp.json() };
  } catch (e) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - start),
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

export async function backendIpGeo(base: string = getBackendBase(), timeoutMs = 8000): Promise<{ ok: boolean; lat?: number; lon?: number; city?: string; country?: string; isp?: string; query?: string; error?: string }> {
  if (!base) return { ok: false, error: 'Kein Backend konfiguriert' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${base}/api/ip-geo`, { signal: controller.signal, cache: 'no-store' });
    if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` };
    return await resp.json();
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally { clearTimeout(timer); }
}

/** WS-URL für den Agenten-Kanal (leer, wenn nicht konfiguriert). */
export function agentWsUrl(base: string = getBackendBase()): string {
  return backendAgentWsUrl(base);
}
