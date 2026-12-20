/**
 * Automatische Diensterkennung — prüft alle nötigen Plattform-Dienste
 * (src/config/services.ts) automatisch, ohne manuelle Port-Eingaben:
 *
 *  - Basis leer  → **gleicher Ursprung** (Dev: Vite-Proxy, Produktion: NGINX)
 *  - Basis gesetzt → Gateway-URL (z. B. https://pi.dingelschwinng.local)
 *
 * Ehrlichkeit: ohne Antwort ist der Status `offline` — es wird nichts
 * simuliert. Hinweis für die APK: HTTPS-Origin → HTTP-Port wird vom
 * WebView als Mixed Content blockiert → dann Gateway (HTTPS) nutzen.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { PLATFORM_SERVICES, type ServiceDef } from '../../config/services';

const STORAGE_KEY = 'platform.gateway.base';
const DEFAULT_TIMEOUT_MS = 4000;
export const REFRESH_INTERVAL_MS = 30_000;

export type ServiceState = 'checking' | 'online' | 'offline';

export interface ServiceStatus {
  id: string;
  state: ServiceState;
  latencyMs: number | null;
  detail: string;
  /** Tatsächlich geprüfte URL (Gateway oder Direkt-Port) */
  url: string;
}

// ────────────────────────── Gateway-Basis ──────────────────────────

/**
 * Build-Zeit-Default (VITE_API_BASE): wird beim Bauen der APK/des
 * Produktions-Bundles festgelegt (z. B. `VITE_API_BASE=https://pi.example`
 * oder docker build --build-arg). Zur Laufzeit setzt der Nutzer die Basis
 * über die Einstellungen (localStorage) — die überschreibt den Build-Wert.
 */
function buildTimeGatewayBase(): string {
  const raw = import.meta.env.VITE_API_BASE ?? '';
  return raw.toString().trim().replace(/\/+$/, '');
}

export function getGatewayBase(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return buildTimeGatewayBase();
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return buildTimeGatewayBase(); // kein Nutzer-Wert → Build-Default
    return raw.trim().replace(/\/+$/, '');
  } catch {
    return buildTimeGatewayBase();
  }
}

export function setGatewayBase(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, trimmed);
    }
  } catch {
    /* Storage nicht verfügbar */
  }
  return trimmed;
}

// ────────────────────────── URL-Bildung ──────────────────────────

function gatewayUrl(base: string, path: string): string {
  return base ? `${base}${path}` : path; // leer = gleicher Ursprung (relativ)
}

function wsFromHttp(url: string): string {
  return url.replace(/^http/, 'ws');
}

function directUrl(def: ServiceDef, host: string): string {
  const proto = def.kind === 'ws' ? 'ws' : 'http';
  return `${proto}://${host}:${def.directPort}${def.directPath}`;
}

// ────────────────────────── Probes ──────────────────────────

function probeHttp(url: string, timeoutMs: number): Promise<{ ok: boolean; latencyMs: number; detail: string }> {
  const start = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal, cache: 'no-store' })
    .then((resp) => {
      clearTimeout(timer);
      const latencyMs = Math.round(performance.now() - start);
      return {
        ok: resp.ok || resp.status < 500, // auch 401/403 = Dienst lebt
        latencyMs,
        detail: resp.ok ? 'erreichbar' : `antwortet (HTTP ${resp.status})`,
      };
    })
    .catch((e: unknown) => {
      clearTimeout(timer);
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - start),
        detail: e instanceof Error ? e.message : 'nicht erreichbar',
      };
    });
}

function probeWs(url: string, timeoutMs: number): Promise<{ ok: boolean; latencyMs: number; detail: string }> {
  return new Promise((resolve) => {
    const start = performance.now();
    let done = false;
    let ws: WebSocket | null = null;
    const finish = (ok: boolean, detail: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
      resolve({ ok, latencyMs: Math.round(performance.now() - start), detail });
    };
    const timer = setTimeout(() => finish(false, `Zeitüberschreitung nach ${timeoutMs} ms`), timeoutMs);
    try {
      ws = new WebSocket(url);
      ws.onopen = () => finish(true, 'WebSocket-Verbindung steht');
      ws.onerror = () => { /* onclose enthält den Auth-/Kapazitätsstatus */ };
      ws.onclose = (ev) => {
        if (ev.code === 1008) finish(true, 'erreichbar (Anmeldung erforderlich)');
        else if (ev.code === 1013) finish(true, 'erreichbar (aktuell ausgelastet)');
        else finish(false, `Verbindung geschlossen (Code ${ev.code})`);
      };
    } catch (e) {
      finish(false, e instanceof Error ? e.message : 'ungültige URL');
    }
  });
}

export async function probeService(def: ServiceDef, base: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<ServiceStatus> {
  const url = def.kind === 'ws' ? wsFromHttp(gatewayUrl(base, def.gatewayPath)) : gatewayUrl(base, def.gatewayPath);
  const res = def.kind === 'ws' ? await probeWs(url, timeoutMs) : await probeHttp(url, timeoutMs);
  return {
    id: def.id,
    state: res.ok ? 'online' : 'offline',
    latencyMs: res.latencyMs,
    detail: res.detail,
    url,
  };
}

/** Prüft ALLE Dienste parallel (Gateway oder gleicher Ursprung). */
export async function probeAll(base: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Record<string, ServiceStatus>> {
  const results = await Promise.all(PLATFORM_SERVICES.map((def) => probeService(def, base, timeoutMs)));
  return Object.fromEntries(results.map((r) => [r.id, r]));
}

/** Direkte Port-Zugriff-URLs (für Anzeige/Einzel-Overrides). */
export function directUrlsForHost(host: string): Record<string, string> {
  const h = host.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return Object.fromEntries(PLATFORM_SERVICES.map((def) => [def.id, directUrl(def, h)]));
}

// ────────────────────────── React-Hook ──────────────────────────

export function usePlatformServices(intervalMs: number = REFRESH_INTERVAL_MS) {
  const [base, setBase] = useState(getGatewayBase());
  const [results, setResults] = useState<Record<string, ServiceStatus>>({});
  const [probing, setProbing] = useState(false);
  const [lastCheck, setLastCheck] = useState<number | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const baseRef = useRef(base);
  baseRef.current = base;

  const refresh = useCallback(async (b: string = baseRef.current) => {
    setProbing(true);
    const r = await probeAll(b);
    setResults(r);
    setLastCheck(Date.now());
    setProbing(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, base]);

  useEffect(() => {
    if (!autoRefresh) return;
    const t = setInterval(() => void refresh(), intervalMs);
    return () => clearInterval(t);
  }, [autoRefresh, intervalMs, refresh]);

  const changeBase = useCallback((b: string) => {
    setGatewayBase(b);
    setBase(b);
  }, []);

  return { base, changeBase, results, probing, lastCheck, autoRefresh, setAutoRefresh, refresh };
}

export const ALL_SERVICES = PLATFORM_SERVICES;
