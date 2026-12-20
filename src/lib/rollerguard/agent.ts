/**
 * RollerGuard Pro – Universal-Agent.
 *
 * Orchestriert die Hintergrundsuche: Konfiguration (Dauer, Intervall,
 * Priorität), Whitelist-getriebene Suche über alle verfügbaren Quellen,
 * rekursives Lernen und Ereignis-Benachrichtigung. Echter Loop mit
 * echten Timern – keine Simulation.
 */

import { comprehensiveSearch, ComprehensiveSearchResult, SearchTarget } from './search';
import { recursiveLearner } from './learning';
import { longTermMemory } from './engine';
import { logTrace } from './logtrace';
import { patternLearner } from './patterns';
import { whitelistStore, WhitelistDevice } from './whitelist';

export interface AgentConfig {
  /** 'unlimited' oder Minuten */
  duration: 'unlimited' | number;
  /** Sekunden zwischen den Suchläufen */
  intervalSec: number;
  priority: 'low' | 'high';
  dynamicPriority: boolean;
  learningMode: boolean;
}

export const DEFAULT_AGENT_CONFIG: AgentConfig = {
  duration: 'unlimited',
  intervalSec: 30,
  priority: 'high',
  dynamicPriority: true,
  learningMode: true,
};

const CONFIG_KEY = 'rollerguard.agent.config';

export function loadAgentConfig(): AgentConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_AGENT_CONFIG };
    const raw = window.localStorage.getItem(CONFIG_KEY);
    return raw === null ? { ...DEFAULT_AGENT_CONFIG } : { ...DEFAULT_AGENT_CONFIG, ...(JSON.parse(raw) as Partial<AgentConfig>) };
  } catch {
    return { ...DEFAULT_AGENT_CONFIG };
  }
}

export function saveAgentConfig(config: AgentConfig): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch {
    /* ignorieren */
  }
}

export interface AgentEvent {
  type: 'started' | 'stopped' | 'found' | 'not_found' | 'error' | 'cycle';
  targetId?: string;
  result?: ComprehensiveSearchResult;
  message: string;
  time: string;
}

export type AgentEventHandler = (event: AgentEvent) => void;

/**
 * Individuelle Push-Entscheidung pro Gerät (Spezifikation: Push
 * individuell pro Gerät). Nur aktive Geräte mit aktiviertem Push
 * lösen Benachrichtigungen aus.
 */
export function shouldNotifyDevice(
  device: { active: boolean; pushEnabled: boolean } | undefined,
  eventType: AgentEvent['type'],
): boolean {
  if (!device) return false;
  if (!device.active || !device.pushEnabled) return false;
  return eventType === 'found';
}

export class UniversalAgent {
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopAt: number | null = null;
  private running = false;
  private config: AgentConfig;
  private onEvent: AgentEventHandler | null = null;
  private lastDetection: number | null = null;

  constructor() {
    this.config = loadAgentConfig();
  }

  setEventHandler(handler: AgentEventHandler): void {
    this.onEvent = handler;
  }

  isRunning(): boolean {
    return this.running;
  }

  getConfig(): AgentConfig {
    return { ...this.config };
  }

  updateConfig(patch: Partial<AgentConfig>): AgentConfig {
    this.config = { ...this.config, ...patch };
    saveAgentConfig(this.config);
    // Laufenden Loop mit neuem Intervall neu starten
    if (this.running) {
      this.clearTimer();
      this.scheduleNext();
    }
    return this.getConfig();
  }

  private emit(event: AgentEvent): void {
    if (this.onEvent) this.onEvent(event);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.stopAt =
      this.config.duration === 'unlimited' ? null : Date.now() + this.config.duration * 60_000;
    logTrace.log('info', `Agent gestartet (Intervall ${this.config.intervalSec}s, Priorität ${this.config.priority})`);
    this.emit({ type: 'started', message: 'Agent gestartet', time: new Date().toISOString() });
    // Sofort erster Lauf, dann Intervall
    void this.runCycle();
    this.scheduleNext();
  }

  private scheduleNext(): void {
    this.clearTimer();
    const intervalMs = this.effectiveIntervalMs();
    this.timer = setInterval(() => void this.runCycle(), intervalMs);
  }

  private effectiveIntervalMs(): number {
    let ms = this.config.intervalSec * 1000;
    // Dynamische Priorität: nach kürzlichem Fund schneller suchen
    if (this.config.dynamicPriority && this.lastDetection !== null) {
      const since = Date.now() - this.lastDetection;
      if (since < 5 * 60_000) ms = Math.max(5000, Math.floor(ms / 3));
    }
    if (this.config.priority === 'high') ms = Math.max(5000, Math.floor(ms * 0.75));
    return ms;
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.clearTimer();
    this.stopAt = null;
    logTrace.log('info', 'Agent gestoppt');
    this.emit({ type: 'stopped', message: 'Agent gestoppt', time: new Date().toISOString() });
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async runCycle(): Promise<void> {
    if (!this.running) return;
    if (this.stopAt !== null && Date.now() >= this.stopAt) {
      logTrace.log('info', 'Agent-Dauer erreicht – automatisch gestoppt');
      this.stop();
      return;
    }

    const devices = whitelistStore.activeDevices();
    if (devices.length === 0) {
      logTrace.log('info', 'Suchlauf übersprungen: keine aktiven Whitelist-Geräte');
      this.emit({ type: 'cycle', message: 'Keine aktiven Geräte', time: new Date().toISOString() });
      return;
    }

    for (const device of devices) {
      await this.searchDevice(device);
    }
    this.emit({ type: 'cycle', message: `Suchlauf abgeschlossen (${devices.length} Gerät/e)`, time: new Date().toISOString() });
  }

  async searchDevice(device: WhitelistDevice): Promise<ComprehensiveSearchResult> {
    const target: SearchTarget = { id: device.id, shortName: device.shortName, mac: device.mac };
    try {
      const result = await comprehensiveSearch(target);

      // Rekursives Lernen pro Quelle
      if (this.config.learningMode) {
        for (const r of result.allSources) {
          if (result.sourcesChecked.includes(r.sourceId)) {
            recursiveLearner.record(r.sourceId, r.found);
          }
        }
      }

      // Zeitmuster-Lernen (Level 2): echte Sichtung aufzeichnen
      patternLearner.record(device.id, result.found, result.sourcesChecked.slice(0, 3).join('+') || 'quellen');
      longTermMemory.updateFromSearch(device.id, result);

      if (result.found && result.bestLocation) {
        this.lastDetection = Date.now();
        logTrace.log(
          'found',
          `${device.icon} ${device.shortName}: ${result.bestLocation.detail}`,
          device.id,
        );
        this.emit({
          type: 'found',
          targetId: device.id,
          result,
          message: `${device.shortName} gefunden`,
          time: new Date().toISOString(),
        });
      } else {
        const checkedReal = result.sourcesChecked.length;
        logTrace.log(
          'info',
          `${device.icon} ${device.shortName}: nicht gefunden (${checkedReal} Quellen geprüft)`,
          device.id,
        );
        this.emit({
          type: 'not_found',
          targetId: device.id,
          result,
          message: `${device.shortName} nicht gefunden`,
          time: new Date().toISOString(),
        });
      }
      return result;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      logTrace.log('error', `${device.shortName}: Suchfehler – ${msg}`, device.id);
      this.emit({ type: 'error', targetId: device.id, message: msg, time: new Date().toISOString() });
      throw e;
    }
  }
}

export const universalAgent = new UniversalAgent();
