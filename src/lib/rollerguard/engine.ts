/**
 * RollerGuard Pro – Agent-Engine (Drei-Säulen-Modell).
 *
 * Perception/Decision/Action-Bausteine aus der Spezifikation, echt und
 * deterministisch umgesetzt:
 *  - Session- & Langzeitgedächtnis (persistiert),
 *  - ToolRouter auf echte Werkzeuge (Suche, Alarm, Aktionen),
 *  - ActionDispatcher mit Chunking (200 Zeichen, Satzgrenzen) und
 *    Rate-Limiting (DM 5 s / Broadcast 15 s),
 *  - Two-Factor-Bestätigung für sicherheitskritische Aktionen (60 s),
 *  - QualityGate (Tier-1-Schwellwerte + Composite CI ≥ 0.80),
 *  - Strategie-Optimierer mit Contribution-Scores (EMA 0.8/0.2, Pruning 0.3),
 *  - Autonomous Engagement (Relevanz/Schwelle),
 *  - SecurityManager mit Bootstrap-Admin-Claim.
 * Es wird nichts simuliert: Bewertungen werden aus echten Suchergebnissen
 * berechnet, Codes/Berechtigungen sind echte Zustandsautomaten.
 */

import { comprehensiveSearch, type ComprehensiveSearchResult, type SearchTarget } from './search';
import { ROLLERGUARD_SOURCES } from './sources';
import { executeAction, playAlertForDevice, type ActionType } from './actions';
import { logTrace } from './logtrace';
import type { AgentEvent } from './agent';

/* ── Session Memory ────────────────────────────────────────────────── */

export interface Session {
  userId: string;
  context: Record<string, unknown>;
  createdAt: number;
  lastActive: number;
}

export class SessionManager {
  private sessions = new Map<string, Session>();
  readonly timeoutMs: number;

  constructor(timeoutMs = 300_000) {
    this.timeoutMs = timeoutMs;
  }

  getOrCreate(userId: string, context: Record<string, unknown> = {}): Session {
    const existing = this.sessions.get(userId);
    const now = Date.now();
    if (existing && now - existing.lastActive < this.timeoutMs) {
      existing.lastActive = now;
      existing.context = { ...existing.context, ...context };
      return existing;
    }
    const session: Session = { userId, context, createdAt: now, lastActive: now };
    this.sessions.set(userId, session);
    return session;
  }

  isExpired(session: Session): boolean {
    return Date.now() - session.lastActive >= this.timeoutMs;
  }

  close(userId: string): void {
    this.sessions.delete(userId);
  }

  activeCount(): number {
    const now = Date.now();
    let n = 0;
    for (const s of this.sessions.values()) {
      if (now - s.lastActive < this.timeoutMs) n++;
    }
    return n;
  }
}

export const sessionManager = new SessionManager();

/* ── Long-Term Memory (persistierte Geräteprofile) ─────────────────── */

const LTM_KEY = 'rollerguard.ltm';

export interface DeviceProfile {
  deviceId: string;
  sightings: number;
  misses: number;
  lastSeen: string | null;
  typicalSources: Record<string, number>;
  lastUpdate: string;
}

type LtmTable = Record<string, DeviceProfile>;

function loadLtm(): LtmTable {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(LTM_KEY);
    return raw === null ? {} : (JSON.parse(raw) as LtmTable);
  } catch {
    return {};
  }
}

function saveLtm(table: LtmTable): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(LTM_KEY, JSON.stringify(table));
  } catch {
    /* ignorieren */
  }
}

export class LongTermMemory {
  updateFromSearch(deviceId: string, result: ComprehensiveSearchResult): DeviceProfile {
    const table = loadLtm();
    const prev = table[deviceId] ?? {
      deviceId,
      sightings: 0,
      misses: 0,
      lastSeen: null,
      typicalSources: {},
      lastUpdate: '',
    };
    if (result.found) {
      prev.sightings += 1;
      prev.lastSeen = result.timestamp;
      if (result.bestLocation) {
        const src = result.bestLocation.sourceId;
        prev.typicalSources[src] = (prev.typicalSources[src] ?? 0) + 1;
      }
    } else {
      prev.misses += 1;
    }
    prev.lastUpdate = new Date().toISOString();
    table[deviceId] = prev;
    saveLtm(table);
    return prev;
  }

  query(deviceId: string): DeviceProfile | null {
    return loadLtm()[deviceId] ?? null;
  }

  all(): DeviceProfile[] {
    return Object.values(loadLtm());
  }
}

export const longTermMemory = new LongTermMemory();

/* ── ToolRouter (echte Werkzeuge) ──────────────────────────────────── */

export interface ToolResult {
  ok: boolean;
  tool: string;
  detail: string;
}

export type ToolName =
  | 'search_device'
  | 'trigger_alarm'
  | 'chirp'
  | 'send_message'
  | 'motor_off'
  | 'battery_disconnect';

export class ToolRouter {
  readonly tools: ToolName[] = [
    'search_device',
    'trigger_alarm',
    'chirp',
    'send_message',
    'motor_off',
    'battery_disconnect',
  ];

  async execute(
    tool: ToolName,
    target: SearchTarget,
    device?: { alertSound?: 'laut' | 'leise' | 'aus'; vibration?: boolean },
  ): Promise<ToolResult> {
    switch (tool) {
      case 'search_device': {
        const result = await comprehensiveSearch(target);
        return {
          ok: result.found,
          tool,
          detail: result.found
            ? `Gefunden über ${result.bestLocation?.sourceId}: ${result.bestLocation?.detail}`
            : `Nicht gefunden (${result.sourcesChecked.length} Quellen real geprüft)`,
        };
      }
      case 'trigger_alarm': {
        const r = await playAlertForDevice(device ?? {});
        return { ok: r.success, tool, detail: r.detail };
      }
      case 'chirp': {
        const r = await executeAction({ deviceId: target.id, type: 'chirp' });
        return { ok: r.success, tool, detail: r.detail };
      }
      case 'send_message':
      case 'motor_off':
      case 'battery_disconnect': {
        const map: Record<string, ActionType> = {
          send_message: 'send_message',
          motor_off: 'motor_off',
          battery_disconnect: 'battery_disconnect',
        };
        const r = await executeAction({ deviceId: target.id, type: map[tool] });
        return { ok: r.success, tool, detail: r.detail };
      }
      default:
        return { ok: false, tool, detail: `Unbekanntes Tool: ${String(tool)}` };
    }
  }
}

export const toolRouter = new ToolRouter();

/* ── ActionDispatcher: Chunking + Rate-Limiting ────────────────────── */

export const CHUNK_SIZE = 200;
export const RATE_LIMITS: Record<'dm' | 'broadcast', number> = { dm: 5, broadcast: 15 };

/** Zerlegt eine Nachricht an Satzgrenzen in Blöcke ≤ CHUNK_SIZE. */
export function chunkMessage(message: string, chunkSize = CHUNK_SIZE): string[] {
  if (message.length <= chunkSize) return [message];
  const chunks: string[] = [];
  const sentences = message.split('. ');
  let current = '';
  for (const sentence of sentences) {
    const candidate = current === '' ? `${sentence}. ` : `${current}${sentence}. `;
    if (candidate.length <= chunkSize) {
      current = candidate;
    } else {
      if (current !== '') chunks.push(current.trim());
      current = `${sentence}. `;
      // Einzelsatz länger als chunkSize: hart schneiden
      while (current.length > chunkSize) {
        chunks.push(current.slice(0, chunkSize).trim());
        current = current.slice(chunkSize);
      }
    }
  }
  if (current.trim() !== '') chunks.push(current.trim());
  return chunks;
}

export interface DispatchPlan {
  kind: 'dm' | 'broadcast';
  chunks: string[];
  /** Geplante Sendeoffsets in Sekunden (Rate-Limit) */
  offsetsSec: number[];
  totalDurationSec: number;
}

export function planDispatch(message: string, kind: 'dm' | 'broadcast'): DispatchPlan {
  const chunks = chunkMessage(message);
  const gap = RATE_LIMITS[kind];
  const offsetsSec = chunks.map((_, i) => i * gap);
  return {
    kind,
    chunks,
    offsetsSec,
    totalDurationSec: offsetsSec[offsetsSec.length - 1] ?? 0,
  };
}

/**
 * Protokolliert den Dispatch-Plan ehrlich im Log-Trace (Chunks + geplante
 * Offsets). Tatsächliches Mesh-Senden erfordert die native Brücke.
 */
export function dispatchToLog(message: string, kind: 'dm' | 'broadcast', targetId?: string): DispatchPlan {
  const plan = planDispatch(message, kind);
  logTrace.log(
    'action',
    `Dispatch-Plan (${kind}, ${plan.chunks.length} Chunk(s), Rate-Limit ${RATE_LIMITS[kind]} s): Versand über Mesh/native Brücke erforderlich`,
    targetId,
  );
  plan.chunks.forEach((chunk, i) => {
    logTrace.log('action', `  Chunk ${i + 1}/${plan.chunks.length} @+${plan.offsetsSec[i]}s: ${chunk}`, targetId);
  });
  return plan;
}

/* ── Two-Factor-Bestätigung (sicherheitskritische Aktionen) ────────── */

interface PendingAction {
  actionId: string;
  actionLabel: string;
  code: string;
  expiresAt: number;
}

export class TwoFactorAction {
  private pending = new Map<string, PendingAction>();
  readonly timeoutMs = 60_000;

  request(actionLabel: string): PendingAction {
    if (typeof globalThis.crypto?.getRandomValues !== 'function') {
      throw new Error('Kryptografischer Zufallsgenerator nicht verfügbar (crypto.getRandomValues).');
    }
    const buf = new Uint32Array(2);
    globalThis.crypto.getRandomValues(buf);
    const actionId = `act_${Date.now().toString(36)}_${buf[0].toString(36)}`;
    const code = String(100000 + (buf[0] % 900000));
    const entry: PendingAction = {
      actionId,
      actionLabel,
      code,
      expiresAt: Date.now() + this.timeoutMs,
    };
    this.pending.set(actionId, entry);
    return entry;
  }

  confirm(actionId: string, code: string): { ok: boolean; detail: string } {
    const entry = this.pending.get(actionId);
    if (!entry) return { ok: false, detail: 'Keine offene Bestätigung für diese Aktion' };
    if (Date.now() > entry.expiresAt) {
      this.pending.delete(actionId);
      return { ok: false, detail: 'Bestätigungszeitraum (60 s) abgelaufen' };
    }
    if (entry.code !== code.trim()) {
      return { ok: false, detail: 'Bestätigungscode falsch' };
    }
    this.pending.delete(actionId);
    return { ok: true, detail: `Aktion „${entry.actionLabel}“ bestätigt` };
  }

  pendingCount(): number {
    return this.pending.size;
  }
}

export const twoFactor = new TwoFactorAction();

/* ── QualityGate ───────────────────────────────────────────────────── */

export const QUALITY_THRESHOLDS = {
  source_quality: 0.4,
  verification: 0.4,
  coverage: 0.35,
  agreement: 0.35,
  recency: 0.3,
} as const;

export interface QualityEvaluation {
  metrics: Record<keyof typeof QUALITY_THRESHOLDS, number>;
  ci: number;
  tier1Passed: boolean;
  tier2Passed: boolean;
  passed: boolean;
}

/** Bewertet ein echtes Suchergebnis (Heuristik auf realen Daten). */
export function evaluateQuality(result: ComprehensiveSearchResult): QualityEvaluation {
  const checkedReal = result.sourcesChecked.length;
  const foundResults = result.allSources.filter(
    (r) => r.found && result.sourcesChecked.includes(r.sourceId),
  );

  const sourceQuality = Math.min(1, checkedReal / 3);

  let verification = 0.3;
  if (result.found && result.bestLocation) {
    const def = ROLLERGUARD_SOURCES.find((s) => s.id === result.bestLocation?.sourceId);
    verification =
      result.bestLocation.accuracyM !== undefined && def
        ? result.bestLocation.accuracyM <= def.accuracyM * 1.5
          ? 1
          : 0.6
        : 0.6;
  }

  const coverage = Math.min(1, checkedReal / 3);
  const agreement = foundResults.length === 0 ? 0.3 : foundResults.length === 1 ? 0.6 : 1;

  let recency = 0.3;
  if (result.found && result.bestLocation) {
    const ageMin = (Date.now() - new Date(result.bestLocation.timestamp).getTime()) / 60_000;
    recency = ageMin < 5 ? 1 : ageMin < 30 ? 0.6 : 0.3;
  }

  const metrics = {
    source_quality: Number(sourceQuality.toFixed(2)),
    verification: Number(verification.toFixed(2)),
    coverage: Number(coverage.toFixed(2)),
    agreement: Number(agreement.toFixed(2)),
    recency: Number(recency.toFixed(2)),
  };

  const ci =
    metrics.source_quality * 0.2 +
    metrics.verification * 0.2 +
    metrics.coverage * 0.25 +
    metrics.agreement * 0.2 +
    metrics.recency * 0.15;

  const tier1Passed = (Object.keys(QUALITY_THRESHOLDS) as Array<keyof typeof QUALITY_THRESHOLDS>).every(
    (k) => metrics[k] >= QUALITY_THRESHOLDS[k],
  );
  const tier2Passed = ci >= 0.8;

  return { metrics, ci: Number(ci.toFixed(3)), tier1Passed, tier2Passed, passed: tier1Passed && tier2Passed };
}

/* ── Strategie-Optimierer (Contribution Scores) ────────────────────── */

const STRATEGY_KEY = 'rollerguard.strategy';

interface StrategyTable {
  contributions: Record<string, number>;
  counts: Record<string, number>;
  pruned: Record<string, boolean>;
}

function loadStrategies(): StrategyTable {
  try {
    if (typeof window === 'undefined' || !window.localStorage)
      return { contributions: {}, counts: {}, pruned: {} };
    const raw = window.localStorage.getItem(STRATEGY_KEY);
    return raw === null
      ? { contributions: {}, counts: {}, pruned: {} }
      : (JSON.parse(raw) as StrategyTable);
  } catch {
    return { contributions: {}, counts: {}, pruned: {} };
  }
}

function saveStrategies(table: StrategyTable): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STRATEGY_KEY, JSON.stringify(table));
  } catch {
    /* ignorieren */
  }
}

export class StrategyOptimizer {
  /** EMA-Anpassung: neu = alt*0.8 + beitrag*0.2; Pruning unter 0.3. */
  record(strategyId: string, contribution: number): void {
    const table = loadStrategies();
    const prev = table.contributions[strategyId] ?? 0.5;
    table.contributions[strategyId] = Number((prev * 0.8 + contribution * 0.2).toFixed(3));
    table.counts[strategyId] = (table.counts[strategyId] ?? 0) + 1;
    for (const [id, score] of Object.entries(table.contributions)) {
      if ((table.counts[id] ?? 0) >= 3 && score < 0.3) table.pruned[id] = true;
    }
    saveStrategies(table);
  }

  isActive(strategyId: string): boolean {
    return loadStrategies().pruned[strategyId] !== true;
  }

  summary(): StrategyTable {
    return loadStrategies();
  }
}

export const strategyOptimizer = new StrategyOptimizer();

/* ── Autonomous Engagement ─────────────────────────────────────────── */

export interface EngagementScore {
  relevance: number;
  urgency: number;
  engage: boolean;
  suggestedAction: string | null;
}

export function scoreEngagement(event: AgentEvent): EngagementScore {
  let relevance = 0.2;
  let urgency = 0.1;
  let suggestedAction: string | null = null;
  switch (event.type) {
    case 'found':
      relevance = 0.9;
      urgency = 0.8;
      suggestedAction = 'Benachrichtigen + optional Alarm/Chirp auslösen';
      break;
    case 'error':
      relevance = 0.7;
      urgency = 0.9;
      suggestedAction = 'Fehler protokollieren, Quelle prüfen';
      break;
    case 'not_found':
      relevance = 0.4;
      urgency = 0.3;
      break;
    case 'started':
    case 'stopped':
      relevance = 0.3;
      urgency = 0.2;
      break;
    case 'cycle':
      relevance = 0.2;
      urgency = 0.1;
      break;
  }
  return { relevance, urgency, engage: relevance > 0.8 && urgency > 0.7, suggestedAction };
}

/* ── SecurityManager (Bootstrap-Admin-Claim) ───────────────────────── */

const SECURITY_KEY = 'rollerguard.security';

export const SENSITIVE_COMMANDS = ['config_update', 'provider_switch', 'whitelist_purge'] as const;

interface SecurityState {
  bootstrapMode: boolean;
  admins: string[];
}

function loadSecurity(): SecurityState {
  try {
    if (typeof window === 'undefined' || !window.localStorage)
      return { bootstrapMode: true, admins: [] };
    const raw = window.localStorage.getItem(SECURITY_KEY);
    return raw === null ? { bootstrapMode: true, admins: [] } : (JSON.parse(raw) as SecurityState);
  } catch {
    return { bootstrapMode: true, admins: [] };
  }
}

function saveSecurity(state: SecurityState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SECURITY_KEY, JSON.stringify(state));
  } catch {
    /* ignorieren */
  }
}

export class SecurityManager {
  state(): SecurityState {
    return loadSecurity();
  }

  /** Im Bootstrap-Modus kann genau einmal ein Admin geclaimt werden. */
  claimAdmin(nodeId: string): { ok: boolean; detail: string } {
    const state = loadSecurity();
    if (!state.bootstrapMode) {
      return { ok: false, detail: 'Bootstrap-Modus bereits abgeschlossen – kein weiterer Claim möglich' };
    }
    state.admins.push(nodeId.trim());
    state.bootstrapMode = false;
    saveSecurity(state);
    logTrace.log('info', `Security: Admin-Claim durch ${nodeId.trim()} (Bootstrap beendet)`);
    return { ok: true, detail: `${nodeId.trim()} ist jetzt Admin; Bootstrap-Modus beendet` };
  }

  isAuthorized(nodeId: string, command: string): boolean {
    const state = loadSecurity();
    if (command === 'admin_claim') return state.bootstrapMode;
    if ((SENSITIVE_COMMANDS as readonly string[]).includes(command)) {
      return state.admins.includes(nodeId);
    }
    return true;
  }
}

export const securityManager = new SecurityManager();
