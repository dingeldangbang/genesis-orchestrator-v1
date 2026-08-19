/**
 * RollerGuard Pro – Log-Trace.
 *
 * Vollständige Abfrage-/Aktions-Historie (persistiert, Ringpuffer).
 */

const STORE_KEY = 'rollerguard.log';
const MAX_ENTRIES = 200;

export interface LogEntry {
  time: string;
  level: 'info' | 'found' | 'error' | 'action';
  message: string;
  targetId?: string;
}

function loadLog(): LogEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(STORE_KEY);
    return raw === null ? [] : (JSON.parse(raw) as LogEntry[]);
  } catch {
    return [];
  }
}

function saveLog(entries: LogEntry[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORE_KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)));
  } catch {
    /* ignorieren */
  }
}

export class LogTrace {
  log(level: LogEntry['level'], message: string, targetId?: string): void {
    const entries = loadLog();
    entries.push({ time: new Date().toISOString(), level, message, targetId });
    saveLog(entries);
  }

  list(limit = 100): LogEntry[] {
    return loadLog().slice(-limit).reverse();
  }

  clear(): void {
    saveLog([]);
  }
}

export const logTrace = new LogTrace();
