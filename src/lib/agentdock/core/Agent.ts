/**
 * AgentDock Core – Agent.
 * Basisklasse aller Agenten (Hardware, Netzwerk, Diagnose, Sicherheit).
 */
import { AgentConfig, AgentContext, AgentResult } from './types';

export abstract class Agent {
  protected readonly config: AgentConfig;

  constructor(config: AgentConfig) {
    this.config = { ...config };
  }

  get name(): string {
    return this.config.name ?? 'Agent';
  }

  get description(): string {
    return this.config.description ?? '';
  }

   
  async initialize(_context: AgentContext): Promise<void> {
    // Standard: nichts zu tun.
  }

  abstract execute(input: any): Promise<AgentResult>;

   
  async shutdown(): Promise<void> {
    // Standard: nichts zu tun.
  }
}
