// ============================================================
// File: agentdock-core/src/tools/UhalHardwareTools.ts
// Beschreibung: UHAL Hardware Tools für AgentDock
// Stand: ohne Mock/Demo – echte Web-Bluetooth-/WebUSB-Zugriffe,
//        echte Netzwerk-Daten; native-only-Zugriffe melden die
//        tatsächliche Anforderung (requiresNative).
// ============================================================

import { Tool } from '../core/Tool';
import { ToolConfig, ToolResult } from '../core/types';
import { nativeRequirement } from '../platform/capabilities';
import {
  bleAvailability,
  bleGrantedDevices,
  bleRequestDevice,
  bleSupported,
} from '../platform/ble';
import { realNetworkStatus } from '../platform/network';
import { usbListDevices, usbRequestDevice, usbSupported } from '../platform/usb';

// ============================================================
// BLE SCAN TOOL (echter Scan/Kopplung über Web Bluetooth)
// ============================================================

export class BleScanTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'ble_scan',
      description: 'Scannt/koppelt BLE-Geräte über Web Bluetooth (real)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    if (!bleSupported()) {
      return {
        success: false,
        error:
          'Web Bluetooth ist in dieser Laufzeit nicht verfügbar. BLE-Zugriff erfordert die native UHAL-Brücke (com.uhal.hardware: bleScan).',
        data: { requiresNative: 'ble' },
      };
    }

    const available = await bleAvailability();
    const granted = await bleGrantedDevices();

    // Interaktiver Scan (System-Dialog) nur auf ausdrücklichen Wunsch –
    // wird von der UI per Benutzer-Geste ausgelöst.
    if (input?.interactive === true) {
      try {
        const picked = await bleRequestDevice();
        const after = await bleGrantedDevices();
        return {
          success: true,
          data: { devices: after, picked, available, timestamp: Date.now() },
        };
      } catch (e) {
        return { success: false, error: e instanceof Error ? e.message : String(e) };
      }
    }

    return {
      success: true,
      data: {
        devices: granted,
        count: granted.length,
        available,
        hint:
          granted.length === 0
            ? 'Noch keine Geräte gekoppelt – „BLE-Scan (interaktiv)“ öffnet den System-Dialog.'
            : undefined,
        timestamp: Date.now(),
      },
    };
  }
}

// ============================================================
// USB LIST TOOL (echte WebUSB-Geräte)
// ============================================================

export class UsbListTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'usb_list',
      description: 'Listet berechtigte USB-Geräte über WebUSB (real)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    if (!usbSupported()) {
      return {
        success: false,
        error:
          'WebUSB ist in dieser Laufzeit nicht verfügbar. USB-Zugriff erfordert die native UHAL-Brücke (com.uhal.hardware: usbList).',
        data: { requiresNative: 'usb' },
      };
    }

    try {
      if (input?.interactive === true) {
        await usbRequestDevice();
      }
      const devices = await usbListDevices();
      return {
        success: true,
        data: {
          devices,
          count: devices.length,
          hint:
            devices.length === 0
              ? 'Keine USB-Geräte berechtigt – interaktive Kopplung öffnet den System-Dialog.'
              : undefined,
          timestamp: Date.now(),
        },
      };
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
}

// ============================================================
// CAN READ TOOL (real: native Anforderung, keine Simulation)
// ============================================================

export class CanReadTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'can_read',
      description: 'CAN-Bus lesen (nur über native UHAL-Brücke)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    return {
      success: false,
      error: nativeRequirement('can'),
      data: {
        requiresNative: 'can',
        requestedInterface: input?.interface ?? null,
        requestedPid: input?.pid ?? null,
      },
    };
  }
}

// ============================================================
// WIFI SCAN TOOL (echter Verbindungsstatus, keine erfundenen SSIDs)
// ============================================================

export class WifiScanTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'wifi_scan',
      description: 'Echter Netzwerkstatus (Capacitor/Browser-APIs)',
    });
  }

  async execute(_input: any): Promise<ToolResult> {
    try {
      const status = await realNetworkStatus();
      return {
        success: true,
        data: {
          status,
          note: nativeRequirement('wifi_ssid_scan'),
          timestamp: Date.now(),
        },
      };
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
}

// ============================================================
// ADB COMMAND TOOL (real: native Anforderung, keine Simulation)
// ============================================================

export class AdbCommandTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'adb_command',
      description: 'ADB-Befehle (nur über native UHAL-Brücke)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    return {
      success: false,
      error: nativeRequirement('adb'),
      data: {
        requiresNative: 'adb',
        requestedCommand: input?.command ?? null,
      },
    };
  }
}

// ============================================================
// MDNS DISCOVER TOOL (real: native Anforderung, keine Simulation)
// ============================================================

export class MdnsDiscoverTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      ...config,
      name: 'mdns_discover',
      description: 'mDNS-Dienst-Erkennung (nur über native UHAL-Brücke)',
    });
  }

  async execute(input: any): Promise<ToolResult> {
    return {
      success: false,
      error: nativeRequirement('mdns'),
      data: {
        requiresNative: 'mdns',
        requestedServiceType: input?.serviceType ?? '_http._tcp.local.',
      },
    };
  }
}
