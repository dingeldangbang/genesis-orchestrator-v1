/**
 * AgentDock Core – Tool.
 * Basisklasse aller Tools (BMS, CAN, WiFi, ADB, ...).
 */
import { ToolConfig, ToolResult } from './types';

export class Tool {
  protected readonly config: ToolConfig;

  constructor(config: ToolConfig) {
    this.config = { ...config };
  }

  get name(): string {
    return this.config.name ?? 'tool';
  }

  get description(): string {
    return this.config.description ?? '';
  }

   
  async execute(_input: any): Promise<ToolResult> {
    throw new Error(`Tool ${this.name}: execute() nicht implementiert`);
  }
}
