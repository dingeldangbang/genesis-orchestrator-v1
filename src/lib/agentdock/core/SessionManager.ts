/**
 * AgentDock Core – Session Management.
 * Fahrzeug-spezifische Sessions für Werkstatt-Workflows.
 */
import { nowIso } from './types';

export interface AgentSession {
  sessionId: string;
  vehicleId: string;
  createdAt: string;
  closedAt?: string;
  metadata: Record<string, any>;
  history: Array<{ time: string; action: string; detail: string }>;
}

export class SessionManager {
  private readonly _sessions: Map<string, AgentSession> = new Map();

  createSession(vehicleId: string, metadata: Record<string, any> = {}): AgentSession {
    const sessionId = `sess_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    const session: AgentSession = {
      sessionId,
      vehicleId,
      createdAt: nowIso(),
      metadata: { ...metadata },
      history: [],
    };
    this._sessions.set(sessionId, session);
    this.record(sessionId, 'session_created', `Session für Fahrzeug ${vehicleId} erstellt`);
    return session;
  }

  getSession(sessionId: string): AgentSession | undefined {
    return this._sessions.get(sessionId);
  }

  closeSession(sessionId: string): boolean {
    const session = this._sessions.get(sessionId);
    if (!session) return false;
    session.closedAt = nowIso();
    this.record(sessionId, 'session_closed', 'Session geschlossen');
    return true;
  }

  record(sessionId: string, action: string, detail: string): void {
    const session = this._sessions.get(sessionId);
    if (session) {
      session.history.push({ time: nowIso(), action, detail });
    }
  }

  listSessions(): AgentSession[] {
    return Array.from(this._sessions.values());
  }
}
