/**
 * AgentDock Core – AgentNode.
 * Node mit Agenten-Kontext (Sessions, Orchestrierung).
 */
import { BaseNode } from './BaseNode';
import { AgentContext } from './types';

export class AgentNode extends BaseNode {
  protected context: AgentContext = {};

  setContext(context: AgentContext): void {
    this.context = { ...context };
  }

  getContext(): AgentContext {
    return { ...this.context };
  }
}
