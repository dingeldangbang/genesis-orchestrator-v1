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

export function getBackendBase(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_BACKEND_BASE;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return DEFAULT_BACKEND_BASE;
    const trimmed = raw.trim();
    return trimmed === '' ? '' : trimmed;
  } catch {
    return DEFAULT_BACKEND_BASE;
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
