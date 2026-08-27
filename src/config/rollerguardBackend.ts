/**
 * RollerGuard-Backend-Anbindung — Basis-URL-Konfiguration.
 *
 * Die APK ist offline-first; das optionale FastAPI-Backend
 * (`rollerguard-backend/`, Default http://127.0.0.1:8000) erweitert sie um
 * globale Quellen, Log-Trace und Agent-Steuerung. Die Basis-URL wird
 * persistiert (localStorage) und in den Einstellungen editierbar gehalten.
 */
const STORAGE_KEY = 'rollerguard.backend.base';

/** Default: lokales Backend (Pi/VPS) — leere String = "nicht konfiguriert". */
export const DEFAULT_BACKEND_BASE = 'http://127.0.0.1:8000';

/**
 * Build-Zeit-Default: ist VITE_API_BASE gesetzt (APK/Produktion hinter dem
 * Gateway), läuft das RollerGuard-Backend unter `${VITE_API_BASE}/rg`
 * (gleiche Zuordnung wie deploy/nginx.conf und der Vite-Dev-Proxy).
 */
function buildTimeBackendBase(): string {
  const gateway = (import.meta.env.VITE_API_BASE ?? '').toString().trim().replace(/\/+$/, '');
  return gateway ? `${gateway}/rg` : DEFAULT_BACKEND_BASE;
}

export function getBackendBase(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return buildTimeBackendBase();
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return buildTimeBackendBase(); // kein Nutzer-Wert → Build-Default
    const trimmed = raw.trim();
    return trimmed === '' ? '' : trimmed;
  } catch {
    return buildTimeBackendBase();
  }
}

export function setBackendBase(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, trimmed);
    }
  } catch {
    /* Storage nicht verfügbar (z. B. privater Modus) */
  }
  return trimmed;
}

/** WebSocket-URL des Agenten-Kanals (ws(s) abgeleitet aus der HTTP-Basis). */
export function backendAgentWsUrl(base: string): string {
  if (!base) return '';
  const withProto = base.startsWith('ws') ? base : base.replace(/^http/, 'ws');
  return `${withProto}/ws/agent`;
}
