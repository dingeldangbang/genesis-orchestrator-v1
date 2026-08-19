/**
 * Echte Client-/Sitzungs-Registry (kein Mock).
 *
 * Clients sind real aufgetretene Sitzungen: jede Aktion über die
 * Agent-Engine wird einer Sitzung (Name + Rolle) zugeordnet und hier
 * persistiert. Es werden keine Clients erfunden — ohne Aktionen bleibt
 * die Liste leer.
 */

export interface ClientSession {
  name: string;
  role: string;
  device: string;
  lastAction: string;
  since: string;
  updatedAt: string;
}

const STORE_KEY = 'uhal.agent.clients';

function readStore(): ClientSession[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(STORE_KEY);
    return raw === null ? [] : (JSON.parse(raw) as ClientSession[]);
  } catch {
    return [];
  }
}

function writeStore(clients: ClientSession[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORE_KEY, JSON.stringify(clients.slice(-50)));
  } catch {
    // ignorieren
  }
}

export class ClientRegistry {
  /** Zeichnet eine echte Aktion einer Sitzung auf. */
  record(name: string, role: string, action: string, device = 'CT45P-X0N'): ClientSession {
    const now = new Date().toISOString();
    const clients = readStore();
    const existing = clients.find((c) => c.name === name);
    let session: ClientSession;
    if (existing) {
      session = { ...existing, role, lastAction: action, updatedAt: now };
      const rest = clients.filter((c) => c.name !== name);
      writeStore([...rest, session]);
    } else {
      session = { name, role, device, lastAction: action, since: now, updatedAt: now };
      writeStore([...clients, session]);
    }
    return session;
  }

  list(): ClientSession[] {
    return readStore().sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }

  count(): number {
    return readStore().length;
  }

  clear(): void {
    writeStore([]);
  }
}

export const clientRegistry = new ClientRegistry();
