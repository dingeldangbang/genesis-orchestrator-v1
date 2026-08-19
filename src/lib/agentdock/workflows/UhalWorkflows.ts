// ============================================================
// File: agentdock-core/src/workflows/UhalWorkflows.ts
// Beschreibung: UHAL-spezifische Workflows für AgentDock
// ============================================================

import { Workflow } from '../core/Workflow';

// ============================================================
// BATTERY DIAGNOSE WORKFLOW
// ============================================================

export class BatteryDiagnoseWorkflow extends Workflow {
  constructor() {
    super({
      name: 'BatteryDiagnose',
      description: 'Führt vollständige Batterie-Diagnose durch',
      steps: [
        {
          id: 'step1',
          name: 'BMS-Daten lesen',
          tool: 'bms_reader',
          params: { command: 'read_all' },
        },
        {
          id: 'step2',
          name: 'Zellspannungen analysieren',
          tool: 'cell_analyzer',
          params: { threshold: 0.05 },
        },
        {
          id: 'step3',
          name: 'SOH berechnen',
          tool: 'soh_calculator',
          params: {},
        },
        {
          id: 'step4',
          name: 'Diagnose-Bericht erstellen',
          tool: 'report_generator',
          params: { format: 'json' },
        },
      ],
    });
  }
}

// ============================================================
// HV SAFETY CHECK WORKFLOW
// ============================================================

export class HvSafetyCheckWorkflow extends Workflow {
  constructor() {
    super({
      name: 'HvSafetyCheck',
      description: 'Führt HV-Sicherheitsprüfung durch',
      steps: [
        {
          id: 'step1',
          name: 'HV-Spannung messen',
          tool: 'hv_reader',
          params: { command: 'read_voltage' },
        },
        {
          id: 'step2',
          name: 'Isolationswiderstand prüfen',
          tool: 'isolation_tester',
          params: { threshold: 500 },
        },
        {
          id: 'step3',
          name: 'Sicherheits-Checklist durchgehen',
          tool: 'safety_checklist',
          params: { type: 'hv' },
        },
        {
          id: 'step4',
          name: 'Prüfbericht erstellen',
          tool: 'report_generator',
          params: { format: 'pdf' },
        },
      ],
    });
  }
}

// ============================================================
// FACTORY RESET WORKFLOW
// ============================================================

export class FactoryResetWorkflow extends Workflow {
  constructor() {
    super({
      name: 'FactoryReset',
      description: 'Führt sicheren Factory Reset durch',
      steps: [
        {
          id: 'step1',
          name: 'Hardware-Token verifizieren',
          tool: 'token_verifier',
          params: { requiredLevel: 3 },
        },
        {
          id: 'step2',
          name: 'Backup erstellen',
          tool: 'backup_creator',
          params: { includeLogs: true },
        },
        {
          id: 'step3',
          name: 'Reset durchführen',
          tool: 'factory_reset',
          params: { level: 'hard' },
        },
        {
          id: 'step4',
          name: 'Audit-Log speichern',
          tool: 'audit_logger',
          params: { event: 'factory_reset' },
        },
      ],
    });
  }
}

// ============================================================
// CALIBRATION WORKFLOW
// ============================================================

export class CalibrationWorkflow extends Workflow {
  constructor() {
    super({
      name: 'Calibration',
      description: 'Führt Geräte-Kalibrierung durch',
      steps: [
        {
          id: 'step1',
          name: 'Referenzwert einlesen',
          tool: 'reference_reader',
          params: { type: 'factory' },
        },
        {
          id: 'step2',
          name: 'Messwerte vergleichen',
          tool: 'comparator',
          params: { tolerance: 0.01 },
        },
        {
          id: 'step3',
          name: 'Kalibrierungsfaktor berechnen',
          tool: 'calibration_calculator',
          params: {},
        },
        {
          id: 'step4',
          name: 'Kalibrierung speichern',
          tool: 'calibration_saver',
          params: {},
        },
      ],
    });
  }
}

// ============================================================
// WORKFLOW REGISTRY
// ============================================================

export class UhalWorkflowRegistry {
  private static _instance: UhalWorkflowRegistry;
  private readonly _workflows: Map<string, Workflow> = new Map();

  private constructor() {
    // Workflows registrieren
    this._workflows.set('battery_diagnose', new BatteryDiagnoseWorkflow());
    this._workflows.set('hv_safety_check', new HvSafetyCheckWorkflow());
    this._workflows.set('factory_reset', new FactoryResetWorkflow());
    this._workflows.set('calibration', new CalibrationWorkflow());
  }

  static getInstance(): UhalWorkflowRegistry {
    if (!UhalWorkflowRegistry._instance) {
      UhalWorkflowRegistry._instance = new UhalWorkflowRegistry();
    }
    return UhalWorkflowRegistry._instance;
  }

  getWorkflow(name: string): Workflow | undefined {
    return this._workflows.get(name);
  }

  listWorkflows(): string[] {
    return Array.from(this._workflows.keys());
  }

  registerWorkflow(workflow: Workflow): void {
    this._workflows.set(workflow.name, workflow);
  }
}
