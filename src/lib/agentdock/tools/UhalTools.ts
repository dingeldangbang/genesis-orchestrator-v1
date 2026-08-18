// ============================================================
// File: agentdock-core/src/tools/UhalTools.ts
// Beschreibung: UHAL-spezifische Tools für AgentDock
// Stand: ohne Mock/Demo – echte BLE-GATT-Zugriffe, echte
//        Operator-Messwerte, echte Zustandsänderungen.
// ============================================================

import { Tool } from '../core/Tool';
import { ToolConfig, ToolResult, nowIso } from '../core/types';
import {
  UHAL_BMS_CHARACTERISTIC,
  UHAL_BMS_SERVICE,
  bleAvailability,
  bleGrantedDevices,
  bleReadCharacteristic,
  bleSupported,
} from '../platform/ble';
import { realNetworkStatus } from '../platform/network';
import { usbListDevices, usbSupported } from '../platform/usb';
import { auditLog } from '../platform/storage';
import { nativeRequirement } from '../platform/capabilities';

// ============================================================
// BMS TOOL (echte Daten: BLE-GATT oder Operator-Messwerte)
// ============================================================

export interface ManualBmsMeasurement {
  voltage?: number;
  current?: number;
  soc?: number;
  temperature?: number;
  capacityRated?: number;
  capacityMeasured?: number;
  cellVoltages?: number[];
  measuredAt?: string;
}

export class BmsTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'bms_reader',
      description: 'Liest BMS-Daten (BLE-GATT real oder Operator-Messwerte)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    const { vehicleId, manual, deviceId } = input ?? {};

    // Pfad A: echte Operator-Messwerte (Werkstatt-Praxis bei externem Messgerät)
    if (manual && typeof manual === 'object' && Object.keys(manual).length > 0) {
      const m = manual as ManualBmsMeasurement;
      const cellVoltages = Array.isArray(m.cellVoltages)
        ? m.cellVoltages.filter((v) => typeof v === 'number' && v > 0)
        : [];
      return {
        success: true,
        data: {
          source: 'manual',
          vehicleId,
          voltage: m.voltage,
          current: m.current,
          soc: m.soc,
          temperature: m.temperature,
          capacityRated: m.capacityRated,
          capacityMeasured: m.capacityMeasured,
          cellVoltages,
          measuredAt: m.measuredAt ?? nowIso(),
        },
        metadata: { vehicleId, timestamp: nowIso() },
      };
    }

    // Pfad B: echter BLE-GATT-Zugriff auf das BMS
    if (!bleSupported()) {
      return {
        success: false,
        error:
          'BMS nicht erreichbar: Web Bluetooth in dieser Laufzeit nicht verfügbar und keine manuellen Messwerte (manual) übergeben.',
      };
    }
    const available = await bleAvailability();
    if (!available) {
      return { success: false, error: 'Bluetooth ist auf diesem Gerät deaktiviert.' };
    }
    const granted = await bleGrantedDevices();
    const target = deviceId ?? granted.find((d) => /bms/i.test(d.name))?.id;
    if (!target) {
      return {
        success: false,
        error:
          'Kein BMS-Gerät gekoppelt. Erst über „BLE-Scan“ koppeln oder manuelle Messwerte (manual) übergeben.',
      };
    }
    try {
      const read = await bleReadCharacteristic(target, UHAL_BMS_SERVICE, UHAL_BMS_CHARACTERISTIC);
      return {
        success: true,
        data: {
          source: 'ble-gatt',
          vehicleId,
          deviceId: target,
          service: UHAL_BMS_SERVICE,
          characteristic: UHAL_BMS_CHARACTERISTIC,
          rawHex: read.hex,
          bytes: read.bytes,
        },
        metadata: { vehicleId, timestamp: nowIso() },
      };
    } catch (e) {
      return {
        success: false,
        error: `BMS-GATT-Lesen fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`,
      };
    }
  }
}

// ============================================================
// CAN-BUS TOOL (real: native Anforderung, keine Simulation)
// ============================================================

export class CanBusTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'can_reader',
      description: 'CAN-Bus-Zugriff (nur über native UHAL-Brücke)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    return {
      success: false,
      error: nativeRequirement('can'),
      data: { requiresNative: 'can', requestedPid: input?.pid ?? null },
    };
  }
}

// ============================================================
// FACTORY RESET TOOL (real: löscht den AgentDock-Zustand)
// ============================================================

export class FactoryResetTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'factory_reset',
      description: 'Setzt den lokalen AgentDock-Zustand zurück (nach Token-Freigabe)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    const { vehicleId } = input ?? {};
    // Der Token-Check erfolgt im Workflow (token_verifier, Schritt 1).
    // Hier: echtes Zurücksetzen des persistierten Zustands.
    const { wipeAll } = await import('../platform/storage');
    const removedKeys = wipeAll();
    auditLog.append('factory_reset', `Zustand zurückgesetzt für ${vehicleId ?? 'unbekannt'}`);
    return {
      success: true,
      data: {
        vehicleId,
        removedKeys,
        removedCount: removedKeys.length,
        message: 'Lokaler AgentDock-Zustand (Tokens, Audit, Kalibrierung, Backups) gelöscht',
        timestamp: Date.now(),
      },
      metadata: { vehicleId, timestamp: nowIso() },
    };
  }
}

// ============================================================
// DIAGNOSE TOOL (real: echte Fähigkeits-/Zustandsdiagnose)
// ============================================================

export class DiagnoseTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'diagnose',
      description: 'Fahrzeug-/Systemdiagnose auf Basis realer Zustandsdaten',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    const { vehicleId, diagnoseType } = input ?? {};
    const checks: Array<{ check: string; ok: boolean; detail: string }> = [];

    // BLE
    try {
      const supported = bleSupported();
      const available = supported ? await bleAvailability() : false;
      const devices = available ? await bleGrantedDevices() : [];
      checks.push({
        check: 'ble',
        ok: available,
        detail: available
          ? `${devices.length} gekoppelte(s) BLE-Gerät(e)`
          : supported
            ? 'Bluetooth deaktiviert'
            : 'Web Bluetooth nicht verfügbar',
      });
    } catch (e) {
      checks.push({ check: 'ble', ok: false, detail: String(e) });
    }

    // USB
    try {
      if (usbSupported()) {
        const devices = await usbListDevices();
        checks.push({ check: 'usb', ok: true, detail: `${devices.length} berechtigte(s) USB-Gerät(e)` });
      } else {
        checks.push({ check: 'usb', ok: false, detail: 'WebUSB nicht verfügbar' });
      }
    } catch (e) {
      checks.push({ check: 'usb', ok: false, detail: String(e) });
    }

    // Netzwerk
    try {
      const net = await realNetworkStatus();
      checks.push({
        check: 'network',
        ok: net.connected,
        detail: `${net.connectionType} (${net.source})`,
      });
    } catch (e) {
      checks.push({ check: 'network', ok: false, detail: String(e) });
    }

    const okCount = checks.filter((c) => c.ok).length;
    return {
      success: true,
      data: {
        vehicleId,
        diagnoseType: diagnoseType ?? 'system',
        checks,
        passed: okCount,
        total: checks.length,
        timestamp: Date.now(),
      },
      metadata: { vehicleId, diagnoseType, timestamp: nowIso() },
    };
  }
}
