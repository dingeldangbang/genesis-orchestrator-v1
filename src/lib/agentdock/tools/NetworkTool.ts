// ============================================================
// File: agentdock-core/src/tools/NetworkTool.ts
// Beschreibung: Generisches Netzwerk-Tool (Status/Ping) – real.
//               Scan liefert echten Verbindungsstatus, Ping eine
//               echte HTTP-Erreichbarkeitsprüfung. Verbindungs-
//               wechsel (SSID join) ist native-only.
// ============================================================

import { Tool } from '../core/Tool';
import { ToolConfig, ToolResult } from '../core/types';
import { nativeRequirement } from '../platform/capabilities';
import { realNetworkStatus, realPing } from '../platform/network';

export class NetworkTool extends Tool {
  constructor(config: ToolConfig = {}) {
    super({
      name: 'network_tool',
      description: 'Netzwerk-Operationen (Status/Ping, real)',
      ...config,
    });
  }

  async execute(input: any): Promise<ToolResult> {
    const { command, parameters } = input ?? {};

    switch (command) {
      case 'scan': {
        const status = await realNetworkStatus();
        return {
          success: true,
          data: {
            status,
            networks: [],
            note: nativeRequirement('wifi_ssid_scan'),
            timestamp: Date.now(),
          },
        };
      }
      case 'connect':
        return {
          success: false,
          error: nativeRequirement('wifi_connect'),
          data: { requiresNative: 'wifi_connect', ssid: parameters?.ssid ?? null },
        };
      case 'disconnect':
        return {
          success: false,
          error: nativeRequirement('wifi_connect'),
          data: { requiresNative: 'wifi_connect' },
        };
      case 'ping': {
        const host = parameters?.host;
        if (!host || typeof host !== 'string') {
          return { success: false, error: 'Ping benötigt einen Host (parameters.host).' };
        }
        const result = await realPing(host);
        return { success: result.reachable, data: result };
      }
      default:
        return { success: false, error: `Unbekannter Netzwerk-Befehl: ${command}` };
    }
  }
}
