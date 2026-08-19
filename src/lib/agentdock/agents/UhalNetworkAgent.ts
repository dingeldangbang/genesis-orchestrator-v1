// ============================================================
// File: agentdock-core/src/agents/UhalNetworkAgent.ts
// Beschreibung: Netzwerk-Agent für UHAL Automotive OS
//              Zugriff auf WiFi, ADB, mDNS, Netzwerk-Dienste
// ============================================================

import { Agent } from '../core/Agent';
import { AgentConfig, AgentContext, AgentResult, errorMessage } from '../core/types';
import { NetworkTool } from '../tools/NetworkTool';

// ============================================================
// NETWORK AGENT CONFIG
// ============================================================

export interface NetworkAgentConfig extends AgentConfig {
  scanNetworks: boolean;
  scanInterval: number;
  adbEnabled: boolean;
  mDNSEnabled: boolean;
}

export enum NetworkType {
  WIFI = 'wifi',
  ADB = 'adb',
  MDNS = 'mdns',
  HTTP = 'http',
  WEBSOCKET = 'websocket',
}

export enum NetworkStatus {
  DISCONNECTED = 'disconnected',
  CONNECTING = 'connecting',
  CONNECTED = 'connected',
  SCANNING = 'scanning',
  ERROR = 'error',
}

// ============================================================
// NETWORK AGENT
// ============================================================

export class UhalNetworkAgent extends Agent {
  private readonly _networkTools: Map<NetworkType, NetworkTool> = new Map();
  private readonly _networkStatus: Map<string, NetworkStatus> = new Map();
  private _scanTimer: ReturnType<typeof setInterval> | null = null;
  private _isRunning = false;

  constructor(config: NetworkAgentConfig) {
    super({
      ...config,
      name: config.name || 'UhalNetworkAgent',
      description: config.description || 'UHAL Network Agent for E-Mobility',
    });

    // Network Tools initialisieren
    this._initializeNetworkTools(config);
  }

  private _initializeNetworkTools(config: NetworkAgentConfig): void {
    // WiFi Tool
    const wifiTool = new NetworkTool({
      name: 'wifi_tool',
      description: 'WiFi-Netzwerk-Management',
    });
    this._networkTools.set(NetworkType.WIFI, wifiTool);

    // ADB Tool (wenn aktiviert)
    if (config.adbEnabled) {
      const adbTool = new NetworkTool({
        name: 'adb_tool',
        description: 'ADB-Debugging',
      });
      this._networkTools.set(NetworkType.ADB, adbTool);
    }

    // mDNS Tool (wenn aktiviert)
    if (config.mDNSEnabled) {
      const mdnsTool = new NetworkTool({
        name: 'mdns_tool',
        description: 'mDNS-Dienst-Erkennung',
      });
      this._networkTools.set(NetworkType.MDNS, mdnsTool);
    }
  }

  // ============================================================
  // AGENT LIFECYCLE
  // ============================================================

  async initialize(_context: AgentContext): Promise<void> {
    this._isRunning = true;
    await this._scanAllNetworks();
    this._startPeriodicScan();
  }

  async execute(input: any): Promise<AgentResult> {
    const { command, networkType, parameters } = input ?? {};

    try {
      let result: any;

      switch (command) {
        case 'scan':
          result = await this._scanNetwork(networkType, parameters);
          break;
        case 'connect':
          result = await this._connectNetwork(networkType, parameters);
          break;
        case 'disconnect':
          result = await this._disconnectNetwork(networkType, parameters);
          break;
        case 'ping':
          result = await this._pingNetwork(networkType, parameters);
          break;
        case 'status':
          result = await this._getNetworkStatus(networkType);
          break;
        case 'adb':
          result = await this._executeAdbCommand(parameters);
          break;
        case 'discover':
          result = await this._discoverServices(parameters);
          break;
        default:
          throw new Error(`Unbekannter Befehl: ${command}`);
      }

      return {
        success: true,
        data: result,
        metadata: {
          networkType,
          command,
          timestamp: new Date().toISOString(),
        },
      };
    } catch (error) {
      return {
        success: false,
        error: errorMessage(error),
        metadata: {
          networkType,
          command,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  async shutdown(): Promise<void> {
    this._isRunning = false;
    if (this._scanTimer) {
      clearInterval(this._scanTimer);
      this._scanTimer = null;
    }
  }

  // ============================================================
  // NETWORK SCANNING
  // ============================================================

  private async _scanAllNetworks(): Promise<void> {
    for (const [type] of this._networkTools) {
      await this._scanNetwork(type, {});
    }
  }

  private async _scanNetwork(type: NetworkType, parameters: any): Promise<any> {
    const tool = this._networkTools.get(type);
    if (!tool) {
      throw new Error(`Netzwerk-Typ ${type} nicht unterstützt`);
    }

    const result = await tool.execute({
      command: 'scan',
      parameters,
    });

    if (result.success) {
      const networks = result.data?.networks || [];
      networks.forEach((network: any) => {
        this._networkStatus.set(
          `${type}_${network.id || network.ssid}`,
          NetworkStatus.DISCONNECTED,
        );
      });
    }

    return result.data;
  }

  private _startPeriodicScan(): void {
    const config = this.config as NetworkAgentConfig;
    this._scanTimer = setInterval(async () => {
      if (this._isRunning) {
        await this._scanAllNetworks();
      }
    }, config.scanInterval || 10000);
  }

  // ============================================================
  // NETWORK CONNECTION
  // ============================================================

  private async _connectNetwork(type: NetworkType, parameters: any): Promise<any> {
    const tool = this._networkTools.get(type);
    if (!tool) {
      throw new Error(`Netzwerk-Typ ${type} nicht unterstützt`);
    }

    const networkId = parameters?.networkId || parameters?.ssid;
    const statusKey = `${type}_${networkId}`;

    this._networkStatus.set(statusKey, NetworkStatus.CONNECTING);

    try {
      const result = await tool.execute({
        command: 'connect',
        parameters,
      });

      if (result.success) {
        this._networkStatus.set(statusKey, NetworkStatus.CONNECTED);
      } else {
        this._networkStatus.set(statusKey, NetworkStatus.ERROR);
      }

      return result.data;
    } catch (error) {
      this._networkStatus.set(statusKey, NetworkStatus.ERROR);
      throw error;
    }
  }

  private async _disconnectNetwork(type: NetworkType, parameters: any): Promise<any> {
    const tool = this._networkTools.get(type);
    if (!tool) {
      throw new Error(`Netzwerk-Typ ${type} nicht unterstützt`);
    }

    const result = await tool.execute({
      command: 'disconnect',
      parameters,
    });

    if (result.success) {
      const networkId = parameters?.networkId || parameters?.ssid;
      if (networkId) {
        const statusKey = `${type}_${networkId}`;
        this._networkStatus.set(statusKey, NetworkStatus.DISCONNECTED);
      }
    }

    return result.data;
  }

  private async _pingNetwork(type: NetworkType, parameters: any): Promise<any> {
    const tool = this._networkTools.get(type);
    if (!tool) {
      throw new Error(`Netzwerk-Typ ${type} nicht unterstützt`);
    }

    const result = await tool.execute({
      command: 'ping',
      parameters,
    });

    return result.data;
  }

   
  private async _getNetworkStatus(type: NetworkType): Promise<any> {
    const statuses: any = {};

    for (const [networkId, status] of this._networkStatus) {
      const [netType] = networkId.split('_');
      if (netType === type) {
        statuses[networkId] = status;
      }
    }

    return {
      type,
      statuses,
      totalNetworks: Object.keys(statuses).length,
      connectedNetworks: Object.values(statuses).filter(
        (s) => s === NetworkStatus.CONNECTED,
      ).length,
    };
  }

  // ============================================================
  // ADB COMMANDS
  // ============================================================

   
  private async _executeAdbCommand(parameters: any): Promise<any> {
    const { command } = parameters ?? {};
    // ADB erfordert einen Host-Prozess bzw. die native UHAL-Brücke.
    // Der WebView kann keine ADB-Sitzung öffnen → ehrliche Anforderung,
    // kein simuliertes Ergebnis.
    throw new Error(
      `ADB-Befehl '${command ?? '?'}' erfordert die native UHAL-Brücke (adbConnect/adbShell) – im WebView nicht verfügbar.`,
    );
  }

  // ============================================================
  // SERVICE DISCOVERY (mDNS)
  // ============================================================

  private async _discoverServices(parameters: any): Promise<any> {
    const { serviceType, timeout } = parameters ?? {};

    // mDNS nutzt Multicast-Sockets und ist im Browser nicht möglich →
    // native Anforderung. Es werden keine Dienste erfunden.
    return {
      services: [],
      serviceType,
      timeout,
      requiresNative: 'mdns',
      note: 'mDNS-Dienst-Erkennung erfordert die native UHAL-Brücke (mdnsDiscover).',
      timestamp: Date.now(),
    };
  }

  // ============================================================
  // SPECIFIC NETWORK OPERATIONS
  // ============================================================

  // --- WiFi Operations ---
  async wifiScan(): Promise<any> {
    return this._scanNetwork(NetworkType.WIFI, {});
  }

  async wifiConnect(ssid: string, password: string): Promise<any> {
    return this._connectNetwork(NetworkType.WIFI, {
      ssid,
      password,
    });
  }

  async wifiDisconnect(): Promise<any> {
    return this._disconnectNetwork(NetworkType.WIFI, {});
  }

  async wifiGetStatus(): Promise<any> {
    return this._getNetworkStatus(NetworkType.WIFI);
  }

  async wifiPing(host: string): Promise<any> {
    return this._pingNetwork(NetworkType.WIFI, { host });
  }

  // --- ADB Operations ---
  async adbConnect(ip: string, port = 5555): Promise<any> {
    return this._executeAdbCommand({
      command: 'connect',
      args: [`${ip}:${port}`],
    });
  }

  async adbShell(command: string): Promise<any> {
    return this._executeAdbCommand({
      command: 'shell',
      args: [command],
    });
  }

  async adbLogcat(filter?: string): Promise<any> {
    return this._executeAdbCommand({
      command: 'logcat',
      args: filter ? [filter] : [],
    });
  }

  // --- mDNS Operations ---
  async mdnsDiscover(serviceType = '_http._tcp.local.'): Promise<any> {
    return this._discoverServices({
      serviceType,
      timeout: 5000,
    });
  }
}
