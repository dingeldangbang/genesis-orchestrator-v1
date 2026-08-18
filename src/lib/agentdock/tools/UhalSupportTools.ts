// ============================================================
// File: agentdock-core/src/tools/UhalSupportTools.ts
// Beschreibung: Support-Tools für die UHAL-Workflows.
// Stand: ohne Mock/Demo – alle Tools arbeiten mit realen
// Eingangswerten (Workflow-Kette oder Operator-Eingaben) und
// persistieren echt. Fehlen erforderliche Werte, melden sie
// einen echten Fehler statt Fantasiedaten.
// ============================================================

import { Tool } from '../core/Tool';
import { ToolConfig, ToolResult, nowIso } from '../core/types';
import { nativeRequirement } from '../platform/capabilities';
import { auditLog, backupStore, calibrationStore, tokenStore } from '../platform/storage';

/** Liest Daten aus einem vorherigen Workflow-Schritt (echte Kette). */
function fromChain(input: any, stepId: string, field: string): any {
  return input?.results?.[stepId]?.data?.[field];
}

// ============================================================
// ZELL-ANALYSE (reale Berechnung aus echten Zellspannungen)
// ============================================================

export class CellAnalyzerTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'cell_analyzer',
      description: 'Analysiert Zellspannungen (Delta-Check, reale Werte)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    let cells: number[] = [];
    if (Array.isArray(input?.cellVoltages)) cells = input.cellVoltages;
    if (cells.length === 0) {
      const chained = fromChain(input, 'step1', 'cellVoltages');
      if (Array.isArray(chained)) cells = chained;
    }
    cells = cells.filter((v) => typeof v === 'number' && v > 0);

    if (cells.length === 0) {
      return {
        success: false,
        error:
          'Keine Zellspannungen vorhanden: bms_reader hat keine cellVoltages geliefert (BLE-Rohdaten oder manuelle Messwerte erforderlich).',
      };
    }

    const threshold: number = input?.threshold ?? 0.05;
    const max = Math.max(...cells);
    const min = Math.min(...cells);
    const delta = Number((max - min).toFixed(4));

    return {
      success: true,
      data: {
        cellCount: cells.length,
        maxVoltage: max,
        minVoltage: min,
        delta,
        threshold,
        balanced: delta <= threshold,
      },
    };
  }
}

// ============================================================
// SOH-BERECHNUNG (reale Formel aus echten Kapazitäten)
// ============================================================

export class SohCalculatorTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'soh_calculator',
      description: 'Berechnet SOH aus realen Kapazitätswerten',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    let rated = input?.capacityRated;
    let measured = input?.capacityMeasured;
    if (typeof rated !== 'number') rated = fromChain(input, 'step1', 'capacityRated');
    if (typeof measured !== 'number') measured = fromChain(input, 'step1', 'capacityMeasured');

    if (typeof rated !== 'number' || typeof measured !== 'number' || rated <= 0) {
      return {
        success: false,
        error:
          'SOH-Berechnung benötigt reale Kapazitätswerte (capacityRated/capacityMeasured) – per BMS-BLE oder als manuelle Messwerte.',
      };
    }

    const soh = Number(((measured / rated) * 100).toFixed(1));
    return {
      success: true,
      data: {
        soh,
        capacityRated: rated,
        capacityMeasured: measured,
        classification: soh >= 90 ? 'gut' : soh >= 75 ? 'beobachten' : 'tausch_pruefen',
      },
    };
  }
}

// ============================================================
// REPORT-GENERATOR (echter Report aus echten Workflow-Daten)
// ============================================================

export class ReportGeneratorTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'report_generator',
      description: 'Erstellt reale Berichte (JSON/HTML) aus Workflow-Daten',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    const format: string = input?.format ?? 'json';
    const reportInput = input?.reportInput ?? input?.results ?? null;

    if (format !== 'json' && format !== 'html' && format !== 'pdf') {
      return { success: false, error: `Unbekanntes Report-Format: ${format}` };
    }

    const json = JSON.stringify(
      {
        title: 'UHAL Diagnose-Bericht',
        vehicleId: input?.vehicleId ?? null,
        generatedAt: nowIso(),
        results: reportInput,
      },
      null,
      2,
    );

    let content = json;
    let mimeType = 'application/json';
    if (format === 'html' || format === 'pdf') {
      // PDF = HTML-Bericht mit Druckanweisung (Browser-/System-Druck → PDF).
      mimeType = 'text/html';
      content = [
        '<!doctype html><html lang="de"><head><meta charset="utf-8">',
        '<title>UHAL Diagnose-Bericht</title>',
        '<style>body{font-family:sans-serif;padding:24px}pre{background:#f4f4f4;padding:12px;border-radius:8px;white-space:pre-wrap}</style>',
        '</head><body><h1>UHAL Diagnose-Bericht</h1>',
        `<p>Fahrzeug: <b>${input?.vehicleId ?? 'unbekannt'}</b> · Erstellt: ${nowIso()}</p>`,
        format === 'pdf' ? '<p><i>Über Drucken → „Als PDF speichern“ exportieren.</i></p>' : '',
        `<pre>${json.replace(/</g, '&lt;')}</pre></body></html>`,
      ].join('\n');
    }

    return {
      success: true,
      data: {
        format,
        mimeType,
        content,
        sizeBytes: new Blob([content]).size,
        vehicleId: input?.vehicleId ?? null,
        generatedAt: nowIso(),
      },
    };
  }
}

// ============================================================
// HV-READER (real: Operator-Messwert oder native Anforderung)
// ============================================================

export class HvReaderTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'hv_reader',
      description: 'HV-Spannung (Operator-Messwert oder native Mess-Hardware)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    if (typeof input?.voltage === 'number') {
      return {
        success: true,
        data: {
          source: 'operator',
          hvVoltage: input.voltage,
          contactorState: input?.contactorState ?? 'offen',
          measuredAt: nowIso(),
        },
      };
    }
    return {
      success: false,
      error: nativeRequirement('hv'),
      data: { requiresNative: 'hv' },
    };
  }
}

// ============================================================
// ISOLATIONS-TESTER (real: Operator-Messwert oder native Messung)
// ============================================================

export class IsolationTesterTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'isolation_tester',
      description: 'Isolationswiderstand (Operator-Messwert oder native Messung)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    const threshold: number = input?.threshold ?? 500;
    if (typeof input?.resistance !== 'number') {
      return {
        success: false,
        error: `${nativeRequirement('hv')} (Parameter: resistance, Operator-Messwert in Ohm/Volt)`,
        data: { requiresNative: 'hv', threshold },
      };
    }
    const measured = input.resistance;
    return {
      success: true,
      data: {
        source: 'operator',
        resistanceOhmPerVolt: measured,
        threshold,
        passed: measured >= threshold,
        measuredAt: nowIso(),
      },
    };
  }
}

// ============================================================
// SAFETY-CHECKLISTE (real: erfordert echte Operator-Bestätigung)
// ============================================================

export const HV_CHECKLIST_ITEMS = [
  { id: 'spannungsfreiheit', label: 'Spannungsfreiheit festgestellt' },
  { id: 'psa', label: 'PSA getragen (Isolierhandschuhe)' },
  { id: 'service-stecker', label: 'Service-Stecker entnommen' },
  { id: 'wiedereinschalten', label: 'Absicherung gegen Wiedereinschalten' },
];

export class SafetyChecklistTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'safety_checklist',
      description: 'Sicherheits-Checkliste (echte Operator-Bestätigungen)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    const confirmations: string[] = Array.isArray(input?.confirmations) ? input.confirmations : [];
    const items = HV_CHECKLIST_ITEMS.map((item) => ({
      ...item,
      confirmed: confirmations.includes(item.id),
    }));
    const missing = items.filter((i) => !i.confirmed).map((i) => i.label);

    if (missing.length > 0) {
      return {
        success: false,
        error: `Sicherheits-Checkliste unvollständig – nicht bestätigt: ${missing.join('; ')}`,
        data: { type: input?.type ?? 'hv', items, allPassed: false },
      };
    }

    return {
      success: true,
      data: { type: input?.type ?? 'hv', items, allPassed: true, confirmedAt: nowIso() },
    };
  }
}

// ============================================================
// TOKEN-VERIFIER (real: Abgleich mit echtem Token-Store)
// ============================================================

export class TokenVerifierTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'token_verifier',
      description: 'Verifiziert Werkstatt-Tokens gegen den Token-Store',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    const requiredLevel: number = input?.requiredLevel ?? 3;
    const token = typeof input?.token === 'string' ? input.token : '';

    if (!token) {
      return {
        success: false,
        error: 'Kein Hardware-/Werkstatt-Token übergeben.',
        data: { verified: false, level: 0, requiredLevel },
      };
    }

    const entry = tokenStore.verify(token);
    if (!entry) {
      return {
        success: false,
        error: 'Token ist nicht im Werkstatt-Token-Store registriert.',
        data: { verified: false, level: 0, requiredLevel },
      };
    }

    const verified = entry.level >= requiredLevel;
    return {
      success: verified,
      data: {
        verified,
        level: entry.level,
        requiredLevel,
        label: entry.label ?? null,
      },
      error: verified
        ? undefined
        : `Token-Level ${entry.level} ist unter dem erforderlichen Level ${requiredLevel}.`,
    };
  }
}

// ============================================================
// BACKUP-CREATOR (real: serialisiert echten Zustand)
// ============================================================

export class BackupCreatorTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'backup_creator',
      description: 'Erstellt echtes Backup des AgentDock-Zustands',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    const payload = input?._stateSnapshot ?? input?.payload ?? null;
    if (!payload) {
      return { success: false, error: 'Kein Zustand für das Backup vorhanden.' };
    }
    const includeLogs = Boolean(input?.includeLogs);
    const { meta, json } = backupStore.create(payload, includeLogs);
    return {
      success: true,
      data: { ...meta, download: { json, mimeType: 'application/json' } },
    };
  }
}

// ============================================================
// AUDIT-LOGGER (real: persistenter Audit-Log)
// ============================================================

export class AuditLoggerTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'audit_logger',
      description: 'Schreibt echte Audit-Log-Einträge (persistiert)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    const entry = auditLog.append(
      input?.event ?? 'unknown',
      `Fahrzeug: ${input?.vehicleId ?? 'unbekannt'} · Workflow-Kontext`,
    );
    return {
      success: true,
      data: { entry, totalEntries: auditLog.entries().length },
    };
  }
}

// ============================================================
// KALIBRIERUNG: REFERENZ / VERGLEICH / FAKTOR / SPEICHERN
// (real: Kalibrierungs-Store + echte Berechnungen)
// ============================================================

export class ReferenceReaderTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'reference_reader',
      description: 'Liest/erfasst Referenzwerte im Kalibrierungs-Store',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    if (input?.capture === true && typeof input?.measuredValue === 'number') {
      const reference = calibrationStore.saveReference(input.measuredValue, input?.unit ?? 'V/V');
      return { success: true, data: { captured: true, reference } };
    }
    const record = calibrationStore.get();
    if (!record.reference) {
      return {
        success: false,
        error:
          'Kein Referenzwert gespeichert. Bitte Referenzmessung durchführen (capture=true, measuredValue=<Wert>).',
      };
    }
    return { success: true, data: { captured: false, reference: record.reference } };
  }
}

export class ComparatorTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'comparator',
      description: 'Vergleicht reale Messwerte mit Referenzwerten',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    let reference = input?.referenceValue;
    if (typeof reference !== 'number') reference = fromChain(input, 'step1', 'reference')?.value;
    if (typeof reference !== 'number') reference = calibrationStore.get().reference?.value;

    let measured = input?.measuredValue;
    if (typeof measured !== 'number') measured = fromChain(input, 'step2', 'measured');

    if (typeof reference !== 'number') {
      return { success: false, error: 'Kein Referenzwert vorhanden (reference_reader).' };
    }
    if (typeof measured !== 'number') {
      return { success: false, error: 'Kein Messwert übergeben (measuredValue).' };
    }

    const tolerance: number = input?.tolerance ?? 0.01;
    const deviation = Number(Math.abs(measured - reference).toFixed(6));
    return {
      success: true,
      data: { reference, measured, deviation, tolerance, withinTolerance: deviation <= tolerance },
    };
  }
}

export class CalibrationCalculatorTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'calibration_calculator',
      description: 'Berechnet den Kalibrierungsfaktor (reale Werte)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    let reference = input?.referenceValue;
    if (typeof reference !== 'number') reference = fromChain(input, 'step2', 'reference');
    let measured = input?.measuredValue;
    if (typeof measured !== 'number') measured = fromChain(input, 'step2', 'measured');

    if (typeof reference !== 'number' || typeof measured !== 'number' || measured === 0) {
      return {
        success: false,
        error: 'Kalibrierungsfaktor benötigt reale Referenz- und Messwerte (comparator-Schritt).',
      };
    }

    const factor = Number((reference / measured).toFixed(6));
    return { success: true, data: { factor, reference, measured } };
  }
}

export class CalibrationSaverTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'calibration_saver',
      description: 'Speichert die Kalibrierung dauerhaft',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    let factor = input?.factor;
    if (typeof factor !== 'number') factor = fromChain(input, 'step3', 'factor');
    if (typeof factor !== 'number') {
      return { success: false, error: 'Kein Kalibrierungsfaktor berechnet (calibration_calculator).' };
    }
    const record = calibrationStore.saveFactor(factor);
    return { success: true, data: { stored: true, record } };
  }
}
