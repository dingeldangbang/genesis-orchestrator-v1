/**
 * AgentDock Core – Workflow-Engine.
 * Orchestration Framework: führt Workflow-Schritte sequenziell über
 * die ToolRegistry aus (Configurable Determinism: Workflows laufen
 * deterministisch – mit oder ohne KI).
 */
import { ToolRegistry } from '../tools/ToolRegistry';
import { nowIso } from './types';

export interface WorkflowStep {
  id: string;
  name: string;
  tool: string;
  params?: Record<string, any>;
}

export interface WorkflowConfig {
  name: string;
  description?: string;
  steps: WorkflowStep[];
}

export interface WorkflowContext {
  parameters: Record<string, any>;
  sessionId?: string;
  [key: string]: any;
}

export interface WorkflowStepResult {
  name: string;
  tool: string;
  success: boolean;
  data?: any;
  error?: string;
}

export interface WorkflowRunResult {
  success: boolean;
  workflow: string;
  results: Record<string, WorkflowStepResult>;
  startedAt: string;
  finishedAt: string;
}

export class Workflow {
  readonly name: string;
  readonly description: string;
  readonly steps: WorkflowStep[];

  constructor(config: WorkflowConfig) {
    this.name = config.name;
    this.description = config.description ?? '';
    this.steps = config.steps.map((s) => ({ ...s }));
  }

  async run(
    registry: ToolRegistry,
    context: WorkflowContext,
  ): Promise<WorkflowRunResult> {
    const startedAt = nowIso();
    const results: Record<string, WorkflowStepResult> = {};
    let success = true;

    for (const step of this.steps) {
      // Echte Datenkette: vorherige Schritt-Ergebnisse werden mitgegeben,
      // damit Tools mit realen Werten weiterarbeiten können.
      const input = {
        ...(step.params ?? {}),
        ...context.parameters,
        results: { ...results },
      };
      const res = await registry.execute(step.tool, input);
      results[step.id] = {
        name: step.name,
        tool: step.tool,
        success: res.success,
        data: res.data,
        error: res.error,
      };
      if (!res.success) {
        success = false;
        break;
      }
    }

    return { success, workflow: this.name, results, startedAt, finishedAt: nowIso() };
  }
}
