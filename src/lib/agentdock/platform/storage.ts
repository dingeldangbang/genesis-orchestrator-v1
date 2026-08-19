/**
 * AgentDock Plattform-Storage.
 *
 * Echte Persistenz über localStorage (Namespaces für Tokens, Audit,
 * Kalibrierung, Backups). Ohne localStorage (selten in WebViews) wird
 * auf einen In-Memory-Speicher ausgewichen – ebenfalls real, aber
 * nicht dauerhaft; der Status `persistent=false` wird mitgeliefert.
 */

const NS = 'uhal.agentdock';

const memoryFallback = new Map<string, string>();

function storageAvailable(): boolean {
  try {
    const w = typeof window !== 'undefined' ? window : undefined;
    if (!w?.localStorage) return false;
    const k = `${NS}.__probe__`;
    w.localStorage.setItem(k, '1');
    w.localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

const useLocal = storageAvailable();

export interface StorageWriteResult {
  persisted: boolean;
}

export function readJSON<T>(key: string, fallback: T): T {
  const fullKey = `${NS}.${key}`;
  try {
    const raw = useLocal
      ? window.localStorage.getItem(fullKey)
      : memoryFallback.get(fullKey) ?? null;
    if (raw === null || raw === undefined) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJSON(key: string, value: unknown): StorageWriteResult {
  const fullKey = `${NS}.${key}`;
  const raw = JSON.stringify(value);
  if (useLocal) {
    window.localStorage.setItem(fullKey, raw);
    return { persisted: true };
  }
  memoryFallback.set(fullKey, raw);
  return { persisted: false };
}

export function removeKey(key: string): void {
  const fullKey = `${NS}.${key}`;
  if (useLocal) {
    window.localStorage.removeItem(fullKey);
  } else {
    memoryFallback.delete(fullKey);
  }
}

/** Löscht ALLE AgentDock-Namespaces (echter Factory Reset des App-Zustands). */
export function wipeAll(): string[] {
  const removed: string[] = [];
  if (useLocal) {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(NS)) keys.push(k);
    }
    keys.forEach((k) => {
      window.localStorage.removeItem(k);
      removed.push(k);
    });
  } else {
    for (const k of Array.from(memoryFallback.keys())) {
      memoryFallback.delete(k);
      removed.push(k);
    }
  }
  return removed;
}

// ─── Werkstatt-Token-Store ────────────────────────────────────

export interface WorkshopToken {
  token: string;
  level: number;
  label?: string;
  createdAt: string;
}

export const tokenStore = {
  list(): WorkshopToken[] {
    return readJSON<WorkshopToken[]>('tokens', []);
  },
  add(token: string, level: number, label?: string): WorkshopToken {
    const entry: WorkshopToken = {
      token,
      level,
      label,
      createdAt: new Date().toISOString(),
    };
    const tokens = tokenStore.list().filter((t) => t.token !== token);
    tokens.push(entry);
    writeJSON('tokens', tokens);
    return entry;
  },
  verify(token: string): WorkshopToken | undefined {
    return tokenStore.list().find((t) => t.token === token);
  },
  remove(token: string): void {
    writeJSON(
      'tokens',
      tokenStore.list().filter((t) => t.token !== token),
    );
  },
};

// ─── Audit-Log ────────────────────────────────────────────────

export interface AuditEntry {
  time: string;
  actor: string;
  action: string;
  detail: string;
}

export const auditLog = {
  entries(): AuditEntry[] {
    return readJSON<AuditEntry[]>('audit', []);
  },
  append(action: string, detail: string, actor = 'werkstatt'): AuditEntry {
    const entry: AuditEntry = {
      time: new Date().toISOString(),
      actor,
      action,
      detail,
    };
    const all = auditLog.entries();
    all.push(entry);
    // Begrenzung auf die letzten 500 Einträge (echte Rotation).
    writeJSON('audit', all.slice(-500));
    return entry;
  },
};

// ─── Kalibrierungs-Store ──────────────────────────────────────

export interface CalibrationReference {
  value: number;
  unit: string;
  capturedAt: string;
}

export interface CalibrationRecord {
  reference: CalibrationReference | null;
  lastFactor: number | null;
  savedAt: string | null;
}

export const calibrationStore = {
  get(): CalibrationRecord {
    return readJSON<CalibrationRecord>('calibration', {
      reference: null,
      lastFactor: null,
      savedAt: null,
    });
  },
  saveReference(value: number, unit: string): CalibrationReference {
    const record = calibrationStore.get();
    const reference: CalibrationReference = {
      value,
      unit,
      capturedAt: new Date().toISOString(),
    };
    writeJSON('calibration', { ...record, reference });
    return reference;
  },
  saveFactor(factor: number): CalibrationRecord {
    const record = calibrationStore.get();
    const updated: CalibrationRecord = {
      ...record,
      lastFactor: factor,
      savedAt: new Date().toISOString(),
    };
    writeJSON('calibration', updated);
    return updated;
  },
};

// ─── Backup-Store ─────────────────────────────────────────────

export interface BackupMeta {
  id: string;
  createdAt: string;
  sizeBytes: number;
  includeLogs: boolean;
}

export const backupStore = {
  create(payload: unknown, includeLogs: boolean): { meta: BackupMeta; json: string } {
    const json = JSON.stringify(payload, null, 2);
    const meta: BackupMeta = {
      id: `bk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      sizeBytes: new Blob([json]).size,
      includeLogs,
    };
    writeJSON(`backup.${meta.id}`, { meta, json });
    const list = readJSON<BackupMeta[]>('backups', []);
    list.push(meta);
    writeJSON('backups', list.slice(-20));
    return { meta, json };
  },
  list(): BackupMeta[] {
    return readJSON<BackupMeta[]>('backups', []);
  },
  load(id: string): { meta: BackupMeta; json: string } | null {
    return readJSON<{ meta: BackupMeta; json: string } | null>(`backup.${id}`, null);
  },
};
