/**
 * 88P3dKart – Datenpersistenz & Speicherstrategie (real).
 *
 * Web-Umsetzung des SQLite-Schemas: Sessions, Voxel/Struktur, Devices,
 * Audit-Log, Checkpoints, Retention-Policy. Persistenz über localStorage
 * (In-Memory-Fallback ohne Browser-Storage). DSGVO-Regeln sind hart
 * durchgesetzt: Personen/Tiere werden NIEMALS gespeichert, Geräte nur
 * anonymisiert (SHA-256-Hash der MAC, Positions-Granularisierung 0.1 m).
 */

import { isPersistable, SemanticType } from './colors';
import { sha256Hex, sha256Sync } from './sha256';

const NS = 'uhal.spatial';

const memoryFallback = new Map<string, string>();

function storageOk(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const k = `${NS}.__probe__`;
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

const useLocal = storageOk();

function readJSON<T>(key: string, fallback: T): T {
  const full = `${NS}.${key}`;
  try {
    const raw = useLocal ? window.localStorage.getItem(full) : memoryFallback.get(full) ?? null;
    if (raw === null || raw === undefined) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown): void {
  const full = `${NS}.${key}`;
  const raw = JSON.stringify(value);
  if (useLocal) window.localStorage.setItem(full, raw);
  else memoryFallback.set(full, raw);
}

function removeKey(key: string): void {
  const full = `${NS}.${key}`;
  if (useLocal) window.localStorage.removeItem(full);
  else memoryFallback.delete(full);
}

// ─── Typen (Spiegel des SQLite-Schemas) ──────────────────────

export interface SpatialSession {
  id: string;
  name: string;
  startTime: number;
  endTime?: number;
  lastActive: number;
  voxelCount: number;
  deviceCount: number;
  status: 'active' | 'completed' | 'crashed' | 'recovering' | 'recovered' | 'deleted';
  checksum?: string;
}

export interface SpatialVoxel {
  id: number;
  sessionId: string;
  x: number;
  y: number;
  z: number;
  color: string;
  size: number;
  semanticType: SemanticType;
  confidence: number;
  createdAt: number;
  lastUpdated: number;
  isStatic: boolean;
  deviceId?: string;
  deviceType?: string;
}

export interface SpatialDevice {
  id: string; // anonymisierte Kennung (SHA-256)
  sessionId: string;
  deviceType: string;
  lastPosition?: { x: number; y: number; z: number };
  lastSeen: number;
}

export interface SpatialAuditEntry {
  time: number;
  action: string;
  objectType: string;
  objectId: string;
}

export interface SpatialCheckpoint {
  sessionId: string;
  time: number;
  voxelCount: number;
  checksum: string;
}

export interface RetentionPolicy {
  maxAgeDays: number;
  maxSessions: number;
  maxVoxelsPerSession: number;
}

export interface LiveObject {
  id: string;
  kind: 'person' | 'animal';
  x: number;
  y: number;
  z: number;
  updatedAt: number;
}

// ─── Anonymisierung (DSGVO) ──────────────────────────────────

const POSITION_GRANULARITY = 0.1; // 10 cm

export function granularize(value: number): number {
  // 10-cm-Raster, gerundet gegen Float-Artefakte (z. B. 1.2000000000000002)
  return Number((Math.round(value / POSITION_GRANULARITY) * POSITION_GRANULARITY).toFixed(3));
}

export async function anonymizeId(mac: string): Promise<string> {
  const hash = await sha256Hex(mac);
  return `ANON_${hash.slice(0, 16)}`;
}

export function anonymizeIdSync(mac: string): string {
  const hash = sha256Sync(new TextEncoder().encode(mac));
  return `ANON_${hash.slice(0, 16)}`;
}

// ─── Store ───────────────────────────────────────────────────

export class SpatialStore {
  // ── Sessions ──
  createSession(name: string): SpatialSession {
    const session: SpatialSession = {
      id: `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      name,
      startTime: Date.now(),
      lastActive: Date.now(),
      voxelCount: 0,
      deviceCount: 0,
      status: 'active',
    };
    const sessions = this.listSessions();
    sessions.push(session);
    writeJSON('sessions', sessions);
    this.audit('create', 'session', session.id);
    return session;
  }

  getSession(id: string): SpatialSession | undefined {
    return this.listSessions().find((s) => s.id === id);
  }

  listSessions(): SpatialSession[] {
    return readJSON<SpatialSession[]>('sessions', []);
  }

  completeSession(id: string): boolean {
    const sessions = this.listSessions();
    const s = sessions.find((x) => x.id === id);
    if (!s) return false;
    s.status = 'completed';
    s.endTime = Date.now();
    s.lastActive = Date.now();
    writeJSON('sessions', sessions);
    this.audit('complete', 'session', id);
    return true;
  }

  // ── Voxel / Struktur (DSGVO-Filter hart) ──
  addVoxel(
    sessionId: string,
    voxel: {
      x: number;
      y: number;
      z: number;
      color: string;
      semanticType: SemanticType | string;
      size?: number;
      confidence?: number;
      deviceId?: string;
      deviceType?: string;
    },
  ): { ok: boolean; id?: number; error?: string } {
    if (!isPersistable(voxel.semanticType)) {
      return {
        ok: false,
        error: `DSGVO: Objekttyp „${voxel.semanticType}" wird niemals gespeichert (nur Live-View).`,
      };
    }
    const voxels = this.listVoxels(sessionId);
    const id = voxels.length > 0 ? Math.max(...voxels.map((v) => v.id)) + 1 : 1;
    const now = Date.now();
    const record: SpatialVoxel = {
      id,
      sessionId,
      x: granularize(voxel.x),
      y: granularize(voxel.y),
      z: granularize(voxel.z),
      color: voxel.color,
      size: voxel.size ?? 0.05,
      semanticType: voxel.semanticType as SemanticType,
      confidence: voxel.confidence ?? 1,
      createdAt: now,
      lastUpdated: now,
      isStatic: voxel.semanticType !== 'device',
      deviceId: voxel.deviceId ? anonymizeIdSync(voxel.deviceId) : undefined,
      deviceType: voxel.deviceType,
    };
    voxels.push(record);
    writeJSON(`voxels.${sessionId}`, voxels);
    this.touchSession(sessionId);
    return { ok: true, id };
  }

  listVoxels(sessionId: string): SpatialVoxel[] {
    return readJSON<SpatialVoxel[]>(`voxels.${sessionId}`, []);
  }

  removeVoxel(sessionId: string, voxelId: number): boolean {
    const voxels = this.listVoxels(sessionId).filter((v) => v.id !== voxelId);
    writeJSON(`voxels.${sessionId}`, voxels);
    this.touchSession(sessionId);
    return true;
  }

  // ── Geräte (anonymisiert) ──
  async upsertDevice(
    sessionId: string,
    rawId: string,
    deviceType: string,
    position?: { x: number; y: number; z: number },
  ): Promise<SpatialDevice> {
    const id = await anonymizeId(rawId);
    const devices = this.listDevices(sessionId);
    const existing = devices.find((d) => d.id === id);
    const record: SpatialDevice = {
      id,
      sessionId,
      deviceType,
      lastPosition: position
        ? { x: granularize(position.x), y: granularize(position.y), z: granularize(position.z) }
        : existing?.lastPosition,
      lastSeen: Date.now(),
    };
    const next = devices.filter((d) => d.id !== id);
    next.push(record);
    writeJSON(`devices.${sessionId}`, next);
    this.touchSession(sessionId);
    return record;
  }

  listDevices(sessionId: string): SpatialDevice[] {
    return readJSON<SpatialDevice[]>(`devices.${sessionId}`, []);
  }

  // ── Live-Objekte (NUR im Speicher, niemals persistiert) ──
  private liveObjects: LiveObject[] = [];

  setLiveObjects(objects: LiveObject[]): void {
    this.liveObjects = objects.map((o) => ({ ...o }));
  }

  getLiveObjects(): LiveObject[] {
    return this.liveObjects.map((o) => ({ ...o }));
  }

  // ── Checkpoints & Integrität ──
  async createCheckpoint(sessionId: string): Promise<SpatialCheckpoint> {
    const voxels = this.listVoxels(sessionId);
    const checksum = await sha256Hex(JSON.stringify(voxels));
    const checkpoint: SpatialCheckpoint = {
      sessionId,
      time: Date.now(),
      voxelCount: voxels.length,
      checksum,
    };
    const checkpoints = this.listCheckpoints(sessionId);
    checkpoints.push(checkpoint);
    writeJSON(`checkpoints.${sessionId}`, checkpoints.slice(-10));
    this.audit('checkpoint', 'session', sessionId);
    return checkpoint;
  }

  listCheckpoints(sessionId: string): SpatialCheckpoint[] {
    return readJSON<SpatialCheckpoint[]>(`checkpoints.${sessionId}`, []);
  }

  async verifyIntegrity(sessionId: string): Promise<{ ok: boolean; detail: string }> {
    const checkpoints = this.listCheckpoints(sessionId);
    if (checkpoints.length === 0) {
      return { ok: true, detail: 'Kein Checkpoint vorhanden (Erstlauf).' };
    }
    const latest = checkpoints[checkpoints.length - 1];
    const voxels = this.listVoxels(sessionId);
    if (voxels.length < latest.voxelCount) {
      return {
        ok: false,
        detail: `Datenverlust erkannt: ${latest.voxelCount - voxels.length} Voxel fehlen seit letztem Checkpoint.`,
      };
    }
    if (voxels.length === latest.voxelCount) {
      const currentChecksum = await sha256Hex(JSON.stringify(voxels));
      if (currentChecksum !== latest.checksum) {
        return { ok: false, detail: 'Integritätsfehler: Voxel-Inhalt weicht vom SHA-256-Checkpoint ab.' };
      }
    }
    return { ok: true, detail: `Integrität verifiziert (${voxels.length} Voxel).` };
  }

  // ── Audit ──
  audit(action: string, objectType: string, objectId: string): void {
    const entries = readJSON<SpatialAuditEntry[]>('audit', []);
    entries.push({ time: Date.now(), action, objectType, objectId });
    writeJSON('audit', entries.slice(-500));
  }

  listAudit(): SpatialAuditEntry[] {
    return readJSON<SpatialAuditEntry[]>('audit', []);
  }

  // ── Retention ──
  getRetentionPolicy(): RetentionPolicy {
    return readJSON<RetentionPolicy>('retention', {
      maxAgeDays: 7,
      maxSessions: 50,
      maxVoxelsPerSession: 500000,
    });
  }

  setRetentionPolicy(policy: RetentionPolicy): void {
    writeJSON('retention', policy);
  }

  applyRetention(): { deletedSessions: string[]; deletedVoxels: number } {
    const policy = this.getRetentionPolicy();
    const cutoff = Date.now() - policy.maxAgeDays * 24 * 60 * 60 * 1000;
    let sessions = this.listSessions();
    const deletedSessions: string[] = [];
    let deletedVoxels = 0;

    for (const s of sessions) {
      if (s.status !== 'active' && s.lastActive < cutoff) {
        deletedSessions.push(s.id);
        deletedVoxels += this.listVoxels(s.id).length;
        removeKey(`voxels.${s.id}`);
        removeKey(`devices.${s.id}`);
        removeKey(`checkpoints.${s.id}`);
      }
    }
    sessions = sessions.filter((s) => !deletedSessions.includes(s.id));

    // Session-Anzahl begrenzen (älteste inaktive zuerst)
    const inactive = sessions
      .filter((s) => s.status !== 'active')
      .sort((a, b) => a.lastActive - b.lastActive);
    const overLimit = inactive.slice(0, Math.max(0, sessions.length - policy.maxSessions));
    for (const s of overLimit) {
      deletedSessions.push(s.id);
      deletedVoxels += this.listVoxels(s.id).length;
      removeKey(`voxels.${s.id}`);
      removeKey(`devices.${s.id}`);
      removeKey(`checkpoints.${s.id}`);
    }
    sessions = sessions.filter((s) => !deletedSessions.includes(s.id));
    writeJSON('sessions', sessions);
    if (deletedSessions.length > 0) {
      this.audit('retention', 'sessions', deletedSessions.join(','));
    }
    return { deletedSessions, deletedVoxels };
  }

  // ── DSGVO: Auskunft & Löschung ──
  exportSessionData(sessionId: string): Record<string, any> {
    const session = this.getSession(sessionId);
    const voxels = this.listVoxels(sessionId);
    const devices = this.listDevices(sessionId);
    return {
      exportedAt: new Date().toISOString(),
      gdprArticle: 'Art. 15 (Auskunft)',
      session,
      voxelCount: voxels.length,
      voxels,
      deviceCount: devices.length,
      devices,
      checkpoints: this.listCheckpoints(sessionId),
      audit: this.listAudit().filter((a) => a.objectId === sessionId),
      note: 'Personen-/Tierdaten sind prinzipiell nicht enthalten (nur Live-View).',
    };
  }

  deleteSessionData(sessionId: string): boolean {
    removeKey(`voxels.${sessionId}`);
    removeKey(`devices.${sessionId}`);
    removeKey(`checkpoints.${sessionId}`);
    const sessions = this.listSessions();
    const s = sessions.find((x) => x.id === sessionId);
    if (s) {
      s.status = 'deleted';
      writeJSON('sessions', sessions);
    }
    this.audit('gdpr_delete', 'session', sessionId);
    return true;
  }

  private touchSession(sessionId: string): void {
    const sessions = this.listSessions();
    const s = sessions.find((x) => x.id === sessionId);
    if (s) {
      s.lastActive = Date.now();
      s.voxelCount = this.listVoxels(sessionId).length;
      s.deviceCount = this.listDevices(sessionId).length;
      writeJSON('sessions', sessions);
    }
  }
}
