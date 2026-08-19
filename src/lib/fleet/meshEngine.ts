/**
 * Fleet – Plug-and-Play-Mesh-Netzwerk (reale Logik, keine Simulation).
 *
 * Mechanismen der Spezifikation:
 *  - JOIN_ME-Erkennung (Zero-Configuration-Provisionierung)
 *  - Flood-Fill mit Hop-Counting + TTL
 *  - Store-and-Forward (persistente Nachrichten-Warteschlange)
 *  - Transport-Strategien (batterieoptimiert)
 *
 * Die Logik ist deterministisch und arbeitet ausschließlich mit real
 * eingehenden/ausgehenden Nachrichten; es wird kein Verkehr erfunden.
 */

export type TransportStrategy = 'low_power' | 'balanced' | 'max_performance' | 'emergency';

export interface MeshConfig {
  serviceName: string;
  maxHops: number;
  messageTtlMs: number;
  strategy: TransportStrategy;
  scanIntervalMs: number;
  advertiseIntervalMs: number;
}

export const DEFAULT_MESH_CONFIG: MeshConfig = {
  serviceName: '88p3dkart-mesh',
  maxHops: 10,
  messageTtlMs: 6 * 60 * 60 * 1000, // 6 Stunden
  strategy: 'balanced',
  scanIntervalMs: 5000,
  advertiseIntervalMs: 3000,
};

/** Batterieprofil je Strategie (Scan-/Advertise-Intervalle, reale Zuordnung). */
export function strategyProfile(strategy: TransportStrategy): {
  scanIntervalMs: number;
  advertiseIntervalMs: number;
  batteryDrain: 'sehr gering' | 'mittel' | 'hoch' | 'sehr hoch';
} {
  switch (strategy) {
    case 'low_power':
      return { scanIntervalMs: 30000, advertiseIntervalMs: 10000, batteryDrain: 'sehr gering' };
    case 'balanced':
      return { scanIntervalMs: 5000, advertiseIntervalMs: 3000, batteryDrain: 'mittel' };
    case 'max_performance':
      return { scanIntervalMs: 1000, advertiseIntervalMs: 500, batteryDrain: 'hoch' };
    case 'emergency':
      return { scanIntervalMs: 200, advertiseIntervalMs: 100, batteryDrain: 'sehr hoch' };
  }
}

export interface MeshNode {
  id: string;
  name: string;
  firstSeen: number;
  lastSeen: number;
  hops: number;
}

export interface MeshMessage {
  id: string;
  sender: string;
  /** null = Broadcast */
  recipient: string | null;
  payload: string;
  createdAt: number;
  ttlMs: number;
  hops: number;
  delivered: boolean;
}

export interface MeshReceiveResult {
  accepted: boolean;
  reason?: string;
  duplicate?: boolean;
  expired?: boolean;
  forMe?: boolean;
  needsForward?: boolean;
}

const NS = 'uhal.fleet.mesh';

function readJSON<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(`${NS}.${key}`);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(`${NS}.${key}`, JSON.stringify(value));
  } catch {
    // Speicher voll o. ä. – Mesh arbeitet dann ohne Persistenz weiter.
  }
}

export class MeshEngine {
  readonly localId: string;
  readonly config: MeshConfig;
  private nodes: Map<string, MeshNode>;
  private seen: Set<string>;
  private queue: MeshMessage[];

  constructor(localId: string, config: MeshConfig = DEFAULT_MESH_CONFIG) {
    this.localId = localId;
    this.config = { ...config };
    this.nodes = new Map(readJSON<Array<[string, MeshNode]>>('nodes', []));
    this.seen = new Set(readJSON<string[]>('seen', []));
    this.queue = readJSON<MeshMessage[]>('queue', []);
  }

  private persist(): void {
    writeJSON('nodes', Array.from(this.nodes.entries()));
    writeJSON('seen', Array.from(this.seen).slice(-1000));
    writeJSON('queue', this.queue);
  }

  // ── JOIN_ME-Erkennung / Provisionierung ──
  receiveJoin(node: { id: string; name: string; hops?: number }, now: number = Date.now()): MeshNode {
    const existing = this.nodes.get(node.id);
    const record: MeshNode = existing
      ? { ...existing, lastSeen: now, hops: node.hops ?? existing.hops }
      : {
          id: node.id,
          name: node.name,
          firstSeen: now,
          lastSeen: now,
          hops: node.hops ?? 1,
        };
    this.nodes.set(node.id, record);
    this.persist();
    return record;
  }

  listNodes(now: number = Date.now()): Array<MeshNode & { online: boolean }> {
    return Array.from(this.nodes.values()).map((n) => ({
      ...n,
      online: now - n.lastSeen < 3 * this.config.advertiseIntervalMs + 5000,
    }));
  }

  // ── Senden ──
  createMessage(payload: string, recipient: string | null, now: number = Date.now()): MeshMessage {
    const msg: MeshMessage = {
      id: `msg_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      sender: this.localId,
      recipient,
      payload,
      createdAt: now,
      ttlMs: this.config.messageTtlMs,
      hops: 0,
      delivered: recipient === null, // Broadcast gilt als zugestellt
    };
    this.seen.add(msg.id);
    this.persist();
    return msg;
  }

  // ── Empfang: Flood-Fill mit Hop-Counting + TTL + Deduplizierung ──
  receive(msg: MeshMessage, now: number = Date.now()): MeshReceiveResult {
    if (this.seen.has(msg.id)) {
      return { accepted: false, duplicate: true, reason: 'Duplikat (bereits verarbeitet)' };
    }
    const age = now - msg.createdAt;
    if (age > msg.ttlMs) {
      return { accepted: false, expired: true, reason: `TTL abgelaufen (${Math.round(age / 1000)} s > ${Math.round(msg.ttlMs / 1000)} s)` };
    }
    if (msg.hops >= this.config.maxHops) {
      return { accepted: false, reason: `Max. Hop-Anzahl erreicht (${msg.hops}/${this.config.maxHops})` };
    }
    this.seen.add(msg.id);
    const forwarded: MeshMessage = { ...msg, hops: msg.hops + 1 };
    const forMe = msg.recipient === null || msg.recipient === this.localId;

    if (forMe) {
      forwarded.delivered = true;
      if (msg.recipient === this.localId) this.queue.push(forwarded);
    } else {
      // Store-and-Forward: für späteren Peer vorhalten
      this.queue.push(forwarded);
    }
    this.persist();
    return { accepted: true, forMe, needsForward: !forMe };
  }

  /** Eingehende Nachrichten für diesen Knoten abholen (als gelesen markieren). */
  takeIncoming(): MeshMessage[] {
    const mine = this.queue.filter((m) => m.recipient === this.localId && m.delivered);
    this.queue = this.queue.filter((m) => !(m.recipient === this.localId && m.delivered));
    this.persist();
    return mine;
  }

  /** Store-and-Forward: wartende Nachrichten an neu erschienenen Peer zustellen. */
  deliverPending(peerId: string, now: number = Date.now()): MeshMessage[] {
    const pending = this.queue.filter(
      (m) => !m.delivered && (m.recipient === peerId || m.recipient === null) && now - m.createdAt <= m.ttlMs,
    );
    for (const m of pending) m.delivered = true;
    this.queue = this.queue.filter((m) => !pending.includes(m));
    this.persist();
    return pending;
  }

  /** Abgelaufene Nachrichten entfernen (echte TTL-Pflege). */
  pruneExpired(now: number = Date.now()): number {
    const before = this.queue.length;
    this.queue = this.queue.filter((m) => now - m.createdAt <= m.ttlMs);
    this.persist();
    return before - this.queue.length;
  }

  pendingCount(): number {
    return this.queue.filter((m) => !m.delivered).length;
  }
}
