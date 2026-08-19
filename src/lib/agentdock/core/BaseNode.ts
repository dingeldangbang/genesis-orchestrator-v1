/**
 * AgentDock Core – BaseNode.
 * Basisklasse aller Nodes (Node-Based Architecture).
 */
import { NodeConfig, NodeInput, NodeOutput } from './types';

export class BaseNode {
  protected readonly config: NodeConfig;

  constructor(config: NodeConfig) {
    this.config = { ...config };
  }

  get id(): string {
    return this.config.id;
  }

  get name(): string {
    return this.config.name;
  }

  get type(): string {
    return this.config.type ?? 'node';
  }

  get category(): string {
    return this.config.category ?? 'generic';
  }

  get description(): string {
    return this.config.description ?? '';
  }

   
  async execute(_input: NodeInput): Promise<NodeOutput> {
    throw new Error(`Node ${this.id}: execute() nicht implementiert`);
  }
}
