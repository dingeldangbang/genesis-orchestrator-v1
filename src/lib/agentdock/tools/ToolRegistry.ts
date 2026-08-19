/**
 * AgentDock Core – ToolRegistry.
 * Zentrale Registrierung und Ausführung aller Tools.
 */
import { Tool } from '../core/Tool';
import { ToolResult, errorMessage } from '../core/types';

export class ToolRegistry {
  private static _instance: ToolRegistry | undefined;
  private readonly _tools: Map<string, Tool> = new Map();

  static getInstance(): ToolRegistry {
    if (!ToolRegistry._instance) {
      ToolRegistry._instance = new ToolRegistry();
    }
    return ToolRegistry._instance;
  }

  register(tool: Tool): void {
    this._tools.set(tool.name, tool);
  }

  get(name: string): Tool | undefined {
    return this._tools.get(name);
  }

  has(name: string): boolean {
    return this._tools.has(name);
  }

  list(): string[] {
    return Array.from(this._tools.keys());
  }

  async execute(name: string, input: any): Promise<ToolResult> {
    const tool = this._tools.get(name);
    if (!tool) {
      return { success: false, error: `Tool nicht registriert: ${name}` };
    }
    try {
      return await tool.execute(input);
    } catch (e) {
      return { success: false, error: errorMessage(e) };
    }
  }
}
