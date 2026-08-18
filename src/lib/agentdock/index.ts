/**
 * AgentDock × UHAL Automotive OS – öffentlicher Einstiegspunkt.
 *
 * Registriert alle UHAL-Tools in der ToolRegistry und liefert eine
 * vorkonfigurierte AgentDock-Instanz (Singleton).
 */
import { AgentDock } from './AgentDock';
import { ToolRegistry } from './tools/ToolRegistry';

// Tools (Spezifikation)
import { BmsTool, CanBusTool, DiagnoseTool, FactoryResetTool } from './tools/UhalTools';
import {
  AdbCommandTool,
  BleScanTool,
  CanReadTool,
  MdnsDiscoverTool,
  UsbListTool,
  WifiScanTool,
} from './tools/UhalHardwareTools';
import {
  AuditLoggerTool,
  BackupCreatorTool,
  CalibrationCalculatorTool,
  CalibrationSaverTool,
  CellAnalyzerTool,
  ComparatorTool,
  HvReaderTool,
  IsolationTesterTool,
  ReferenceReaderTool,
  ReportGeneratorTool,
  SafetyChecklistTool,
  SohCalculatorTool,
  TokenVerifierTool,
} from './tools/UhalSupportTools';

// Re-Exports (Nodes registrieren, siehe nächste Schritte der Spezifikation)
export { UhalHardwareNode, UhalDiagnoseNode, UhalWorkshopNode } from './nodes/UhalHardwareNode';
export { UhalHardwareAgent, HardwareStatus, HardwareType } from './agents/UhalHardwareAgent';
export { UhalNetworkAgent, NetworkStatus, NetworkType } from './agents/UhalNetworkAgent';
export {
  BatteryDiagnoseWorkflow,
  CalibrationWorkflow,
  FactoryResetWorkflow,
  HvSafetyCheckWorkflow,
  UhalWorkflowRegistry,
} from './workflows/UhalWorkflows';
export { AgentDock } from './AgentDock';
export { ToolRegistry } from './tools/ToolRegistry';
export type { AgentSession } from './core/SessionManager';
export type { EvaluationReport } from './core/EvaluationRunner';
export type {
  WorkflowRunResult,
  WorkflowStepResult,
} from './core/Workflow';

// Plattform (echte Fähigkeiten, keine Simulation)
export { detectCapabilities, nativeRequirement } from './platform/capabilities';
export type { PlatformCapabilities } from './platform/capabilities';
export {
  auditLog,
  backupStore,
  calibrationStore,
  tokenStore,
} from './platform/storage';
export type {
  AuditEntry,
  BackupMeta,
  CalibrationRecord,
  WorkshopToken,
} from './platform/storage';
export { HV_CHECKLIST_ITEMS } from './tools/UhalSupportTools';

let _dock: AgentDock | null = null;

/** Registriert alle UHAL-Tools und liefert die AgentDock-Singleton-Instanz. */
export function getAgentDock(): AgentDock {
  if (_dock) return _dock;

  const registry = ToolRegistry.getInstance();

  // Diagnose-/Werkstatt-Tools
  [
    new BmsTool(),
    new CanBusTool(),
    new FactoryResetTool(),
    new DiagnoseTool(),
  ].forEach((t) => registry.register(t));

  // Hardware-/Netzwerk-Tools
  [
    new BleScanTool(),
    new UsbListTool(),
    new CanReadTool(),
    new WifiScanTool(),
    new AdbCommandTool(),
    new MdnsDiscoverTool(),
  ].forEach((t) => registry.register(t));

  // Workflow-Support-Tools
  [
    new CellAnalyzerTool(),
    new SohCalculatorTool(),
    new ReportGeneratorTool(),
    new HvReaderTool(),
    new IsolationTesterTool(),
    new SafetyChecklistTool(),
    new TokenVerifierTool(),
    new BackupCreatorTool(),
    new AuditLoggerTool(),
    new ReferenceReaderTool(),
    new ComparatorTool(),
    new CalibrationCalculatorTool(),
    new CalibrationSaverTool(),
  ].forEach((t) => registry.register(t));

  _dock = new AgentDock(registry);
  return _dock;
}
