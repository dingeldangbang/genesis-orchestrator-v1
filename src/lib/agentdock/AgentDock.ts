/**
 * AgentDock – Orchestrierungs-Fassade für UHAL Automotive OS.
 *
 * Diese Fassade bildet exakt den MethodChannel-Vertrag der
 * Flutter-App ab (com.uhal.agentdock): executeNode, executeWorkflow,
 * executeTool, createSession, getSession, closeSession, runEvaluation.
 * Dadurch teilen sich Web-APK und Flutter-App dieselbe API.
 */
import { BaseNode } from './core/BaseNode';
import { EvaluationReport, EvaluationRunner } from './core/EvaluationRunner';
import { AgentSession, SessionManager } from './core/SessionManager';
import { WorkflowRunResult } from './core/Workflow';
import { NodeOutput, ToolResult, errorMessage, nowIso } from './core/types';
import { PlatformCapabilities, detectCapabilities } from './platform/capabilities';
import { auditLog, backupStore, calibrationStore, tokenStore } from './platform/storage';
import { UhalHardwareNode, UhalDiagnoseNode, UhalWorkshopNode } from './nodes/UhalHardwareNode';
import { ToolRegistry } from './tools/ToolRegistry';
import { UhalWorkflowRegistry } from './workflows/UhalWorkflows';
import { UhalHardwareAgent, HardwareType } from './agents/UhalHardwareAgent';
import { UhalNetworkAgent } from './agents/UhalNetworkAgent';

export class AgentDock {
  readonly toolRegistry: ToolRegistry;
  readonly workflows: UhalWorkflowRegistry;
  readonly sessions: SessionManager;
  readonly evaluation: EvaluationRunner;

  private readonly _nodes: Map<string, BaseNode> = new Map();
  readonly hardwareAgent: UhalHardwareAgent;
  readonly networkAgent: UhalNetworkAgent;

  constructor(toolRegistry: ToolRegistry) {
    this.toolRegistry = toolRegistry;
    this.workflows = UhalWorkflowRegistry.getInstance();
    this.sessions = new SessionManager();
    this.evaluation = new EvaluationRunner();

    // UHAL Nodes registrieren
    this._nodes.set(
      'uhal_hardware',
      new UhalHardwareNode({ id: 'uhal_hardware', name: 'UHAL Hardware Node' }),
    );
    this._nodes.set(
      'uhal_diagnose',
      new UhalDiagnoseNode({ id: 'uhal_diagnose', name: 'UHAL Diagnose Node' }),
    );
    this._nodes.set(
      'uhal_workshop',
      new UhalWorkshopNode({ id: 'uhal_workshop', name: 'UHAL Workshop Node' }),
    );

    // Agenten (autoConnect=false: Scans erfolgen on-demand, keine Timer im WebView)
    this.hardwareAgent = new UhalHardwareAgent({
      id: 'agent_hardware',
      hardwareTypes: [HardwareType.BLE, HardwareType.USB, HardwareType.CAN],
      autoConnect: false,
      scanInterval: 5000,
      timeout: 5000,
    });
    this.networkAgent = new UhalNetworkAgent({
      id: 'agent_network',
      scanNetworks: true,
      scanInterval: 10000,
      adbEnabled: true,
      mDNSEnabled: true,
    });
  }

  // ─── Node Execution ──────────────────────────────────────────
  async executeNode(params: {
    nodeType: string;
    command: string;
    parameters?: Record<string, any>;
  }): Promise<NodeOutput> {
    const node = this._nodes.get(params.nodeType);
    if (!node) {
      return { success: false, error: `Unbekannter Node-Typ: ${params.nodeType}` };
    }
    try {
      return await node.execute({ command: params.command, ...(params.parameters ?? {}) });
    } catch (e) {
      return { success: false, error: errorMessage(e) };
    }
  }

  // ─── Hardware Nodes ──────────────────────────────────────────
  executeHardwareNode(params: {
    hardwareType: string;
    command: string;
    parameters?: Record<string, any>;
  }): Promise<NodeOutput> {
    return this.executeNode({
      nodeType: 'uhal_hardware',
      command: params.command,
      parameters: { hardwareType: params.hardwareType, ...(params.parameters ?? {}) },
    });
  }

  // ─── Diagnose Nodes ──────────────────────────────────────────
  executeDiagnoseNode(params: {
    vehicleId: string;
    diagnoseType: string;
    parameters?: Record<string, any>;
  }): Promise<NodeOutput> {
    return this.executeNode({
      nodeType: 'uhal_diagnose',
      command: 'diagnose',
      parameters: {
        vehicleId: params.vehicleId,
        diagnoseType: params.diagnoseType,
        ...(params.parameters ?? {}),
      },
    });
  }

  // ─── Workshop Nodes ──────────────────────────────────────────
  executeWorkshopNode(params: {
    action: string;
    vehicleId: string;
    parameters?: Record<string, any>;
  }): Promise<NodeOutput> {
    return this.executeNode({
      nodeType: 'uhal_workshop',
      command: params.action,
      parameters: {
        action: params.action,
        vehicleId: params.vehicleId,
        ...(params.parameters ?? {}),
      },
    });
  }

  // ─── Workflows ──────────────────────────────────────────────
  async executeWorkflow(params: {
    workflowName: string;
    parameters?: Record<string, any>;
  }): Promise<WorkflowRunResult | { success: false; error: string }> {
    const workflow = this.workflows.getWorkflow(params.workflowName);
    if (!workflow) {
      return { success: false, error: `Unbekannter Workflow: ${params.workflowName}` };
    }
    // Echter Zustands-Snapshot für Backup-Schritte (backup_creator).
    const merged = {
      ...(params.parameters ?? {}),
      _stateSnapshot: this.stateSnapshot(),
    };
    return workflow.run(this.toolRegistry, { parameters: merged });
  }

  // ─── Tools ──────────────────────────────────────────────────
  executeTool(params: { toolName: string; parameters?: Record<string, any> }): Promise<ToolResult> {
    return this.toolRegistry.execute(params.toolName, params.parameters ?? {});
  }

  // ─── Session Management ─────────────────────────────────────
  createSession(params: { vehicleId: string; metadata?: Record<string, any> }): AgentSession {
    return this.sessions.createSession(params.vehicleId, params.metadata ?? {});
  }

  getSession(params: { sessionId: string }): AgentSession | undefined {
    return this.sessions.getSession(params.sessionId);
  }

  closeSession(params: { sessionId: string }): boolean {
    return this.sessions.closeSession(params.sessionId);
  }

  // ─── Evaluation ─────────────────────────────────────────────
  runEvaluation(params: {
    agentId: string;
    evaluationType: string;
    parameters?: Record<string, any>;
  }): EvaluationReport {
    return this.evaluation.run(params.agentId, params.evaluationType, params.parameters ?? {});
  }

  // ─── Status ─────────────────────────────────────────────────
  status(): Record<string, any> {
    return {
      framework: 'AgentDock × UHAL Automotive OS',
      device: 'Honeywell CT45P-X0N (Android 11)',
      nodes: Array.from(this._nodes.keys()),
      tools: this.toolRegistry.list(),
      workflows: this.workflows.listWorkflows(),
      agents: [this.hardwareAgent.name, this.networkAgent.name],
      openSessions: this.sessions.listSessions().filter((s) => !s.closedAt).length,
      capabilities: this.capabilities(),
      timestamp: nowIso(),
    };
  }

  /** Echte Plattform-Fähigkeiten (nichts simuliert). */
  capabilities(): PlatformCapabilities {
    return detectCapabilities();
  }

  /** Echter Zustands-Snapshot (Sessions, Audit, Tokens, Kalibrierung, Backups). */
  stateSnapshot(): Record<string, any> {
    return {
      sessions: this.sessions.listSessions(),
      audit: auditLog.entries(),
      tokens: tokenStore.list().map((t) => ({ ...t, token: `***${t.token.slice(-4)}` })),
      calibration: calibrationStore.get(),
      backups: backupStore.list(),
      openSessions: this.sessions.listSessions().filter((s) => !s.closedAt).length,
      timestamp: nowIso(),
    };
  }
}
