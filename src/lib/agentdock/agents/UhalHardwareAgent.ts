// ============================================================
// File: agentdock-core/src/agents/UhalHardwareAgent.ts
// Beschreibung: Hardware-Agent für UHAL Automotive OS
//              Zugriff auf BLE, USB, CAN, WiFi
// ============================================================

import { Agent } from '../core/Agent';
import { AgentConfig, AgentContext, AgentResult, errorMessage } from '../core/types';
import { UhalHardwareNode } from '../nodes/UhalHardwareNode';

// ============================================================
// HARDWARE AGENT CONFIG
// ============================================================

export interface HardwareAgentConfig extends AgentConfig {
  hardwareTypes: HardwareType[];
  autoConnect: boolean;
  scanInterval: number;
  timeout: number;
}

export enum HardwareType {
  BLE = 'ble',
  USB = 'usb',
  CAN = 'can',
  WiFi = 'wifi',
  NFC = 'nfc',
}

export enum HardwareStatus {
  DISCONNECTED = 'disconnected',
  CONNECTING = 'connecting',
  CONNECTED = 'connected',
  ERROR = 'error',
  SCANNING = 'scanning',
}

// ============================================================
// HARDWARE AGENT
// ============================================================

export class UhalHardwareAgent extends Agent {
  private readonly _hardwareNodes: Map<HardwareType, UhalHardwareNode> = new Map();
  private readonly _deviceStatus: Map<string, HardwareStatus> = new Map();
  private _scanTimer: ReturnType<typeof setInterval> | null = null;
  private _autoConnectTimer: ReturnType<typeof setInterval> | null = null;
  private _isRunning = false;

  constructor(config: HardwareAgentConfig) {
    super({
      ...config,
      name: config.name || 'UhalHardwareAgent',
      description: config.description || 'UHAL Hardware Agent for E-Mobility',
    });

    // Hardware Nodes initialisieren
    config.hardwareTypes.forEach((type) => {
      const node = new UhalHardwareNode({
        id: `hardware_${type}`,
        name: `${type.toUpperCase()} Hardware Node`,
        type: 'uhal_hardware',
      });
      this._hardwareNodes.set(type, node);
    });

    // Auto-Connect starten
    if (config.autoConnect) {
      this._startAutoConnect();
    }
  }

  // ============================================================
  // AGENT LIFECYCLE
  // ============================================================

  async initialize(_context: AgentContext): Promise<void> {
    this._isRunning = true;
    await this._scanAllHardware();
    this._startPeriodicScan();
  }

  async execute(input: any): Promise<AgentResult> {
    const { command, hardwareType, parameters } = input ?? {};

    try {
      let result: any;

      switch (command) {
        case 'scan':
          result = await this._scanHardware(hardwareType, parameters);
          break;
        case 'connect':
          result = await this._connectHardware(hardwareType, parameters);
          break;
        case 'disconnect':
          result = await this._disconnectHardware(hardwareType, parameters);
          break;
        case 'read':
          result = await this._readHardware(hardwareType, parameters);
          break;
        case 'write':
          result = await this._writeHardware(hardwareType, parameters);
          break;
        case 'status':
          result = await this._getHardwareStatus(hardwareType);
          break;
        default:
          throw new Error(`Unbekannter Befehl: ${command}`);
      }

      return {
        success: true,
        data: result,
        metadata: {
          hardwareType,
          command,
          timestamp: new Date().toISOString(),
        },
      };
    } catch (error) {
      return {
        success: false,
        error: errorMessage(error),
        metadata: {
          hardwareType,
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
    if (this._autoConnectTimer) {
      clearInterval(this._autoConnectTimer);
      this._autoConnectTimer = null;
    }

    // Alle Hardware-Verbindungen trennen
    for (const [type] of this._hardwareNodes) {
      await this._disconnectHardware(type, {});
    }
  }

  // ============================================================
  // HARDWARE SCANNING
  // ============================================================

  private async _scanAllHardware(): Promise<void> {
    for (const [type] of this._hardwareNodes) {
      await this._scanHardware(type, {});
    }
  }

  private async _scanHardware(type: HardwareType, parameters: any): Promise<any> {
    const node = this._hardwareNodes.get(type);
    if (!node) {
      throw new Error(`Hardware-Typ ${type} nicht unterstützt`);
    }

    const result = await node.execute({
      hardwareType: type,
      command: 'scan',
      parameters,
    });

    if (result.success) {
      const devices = result.data?.devices || [];
      devices.forEach((device: any) => {
        this._deviceStatus.set(
          `${type}_${device.id || device.address}`,
          HardwareStatus.DISCONNECTED,
        );
      });
    }

    return result.data;
  }

  private _startPeriodicScan(): void {
    const config = this.config as HardwareAgentConfig;
    this._scanTimer = setInterval(async () => {
      if (this._isRunning) {
        await this._scanAllHardware();
      }
    }, config.scanInterval || 5000);
  }

  private _startAutoConnect(): void {
    // Auto-Connect für alle gefundenen Geräte
    this._autoConnectTimer = setInterval(async () => {
      for (const [deviceId, status] of this._deviceStatus) {
        if (status === HardwareStatus.DISCONNECTED) {
          const [type] = deviceId.split('_');
          await this._connectHardware(type as HardwareType, {
            deviceId,
          });
        }
      }
    }, 10000);
  }

  // ============================================================
  // HARDWARE CONNECTION
  // ============================================================

  private async _connectHardware(type: HardwareType, parameters: any): Promise<any> {
    const node = this._hardwareNodes.get(type);
    if (!node) {
      throw new Error(`Hardware-Typ ${type} nicht unterstützt`);
    }

    const deviceId = parameters?.deviceId || parameters?.address;
    const statusKey = `${type}_${deviceId}`;

    this._deviceStatus.set(statusKey, HardwareStatus.CONNECTING);

    try {
      const result = await node.execute({
        hardwareType: type,
        command: 'connect',
        parameters,
      });

      if (result.success) {
        this._deviceStatus.set(statusKey, HardwareStatus.CONNECTED);
      } else {
        this._deviceStatus.set(statusKey, HardwareStatus.ERROR);
      }

      return result.data;
    } catch (error) {
      this._deviceStatus.set(statusKey, HardwareStatus.ERROR);
      throw error;
    }
  }

  private async _disconnectHardware(type: HardwareType, parameters: any): Promise<any> {
    const node = this._hardwareNodes.get(type);
    if (!node) {
      throw new Error(`Hardware-Typ ${type} nicht unterstützt`);
    }

    const result = await node.execute({
      hardwareType: type,
      command: 'disconnect',
      parameters,
    });

    if (result.success) {
      const deviceId = parameters?.deviceId || parameters?.address;
      if (deviceId) {
        const statusKey = `${type}_${deviceId}`;
        this._deviceStatus.set(statusKey, HardwareStatus.DISCONNECTED);
      }
    }

    return result.data;
  }

  // ============================================================
  // HARDWARE READ/WRITE
  // ============================================================

  private async _readHardware(type: HardwareType, parameters: any): Promise<any> {
    const node = this._hardwareNodes.get(type);
    if (!node) {
      throw new Error(`Hardware-Typ ${type} nicht unterstützt`);
    }

    const result = await node.execute({
      hardwareType: type,
      command: 'read',
      parameters,
    });

    return result.data;
  }

  private async _writeHardware(type: HardwareType, parameters: any): Promise<any> {
    const node = this._hardwareNodes.get(type);
    if (!node) {
      throw new Error(`Hardware-Typ ${type} nicht unterstützt`);
    }

    const result = await node.execute({
      hardwareType: type,
      command: 'write',
      parameters,
    });

    return result.data;
  }

  // ============================================================
  // STATUS
  // ============================================================

   
  private async _getHardwareStatus(type: HardwareType): Promise<any> {
    const statuses: any = {};

    for (const [deviceId, status] of this._deviceStatus) {
      const [devType] = deviceId.split('_');
      if (devType === type) {
        statuses[deviceId] = status;
      }
    }

    return {
      type,
      statuses,
      totalDevices: Object.keys(statuses).length,
      connectedDevices: Object.values(statuses).filter(
        (s) => s === HardwareStatus.CONNECTED,
      ).length,
    };
  }

  getDeviceStatus(deviceId: string): HardwareStatus | undefined {
    return this._deviceStatus.get(deviceId);
  }

  getConnectedDevices(): string[] {
    return Array.from(this._deviceStatus.entries())
      .filter(([, status]) => status === HardwareStatus.CONNECTED)
      .map(([deviceId]) => deviceId);
  }

  // ============================================================
  // SPECIFIC HARDWARE OPERATIONS
  // ============================================================

  // --- BLE Operations ---
  async bleScan(parameters?: any): Promise<any> {
    return this._scanHardware(HardwareType.BLE, parameters || {});
  }

  async bleConnect(address: string, parameters?: any): Promise<any> {
    return this._connectHardware(HardwareType.BLE, {
      address,
      ...parameters,
    });
  }

  async bleReadCharacteristic(
    address: string,
    serviceUuid: string,
    characteristicUuid: string,
  ): Promise<any> {
    return this._readHardware(HardwareType.BLE, {
      address,
      serviceUuid,
      characteristicUuid,
    });
  }

  async bleWriteCharacteristic(
    address: string,
    serviceUuid: string,
    characteristicUuid: string,
    data: Uint8Array,
  ): Promise<any> {
    return this._writeHardware(HardwareType.BLE, {
      address,
      serviceUuid,
      characteristicUuid,
      data: Array.from(data),
    });
  }

  // --- USB Operations ---
  async usbList(): Promise<any> {
    return this._scanHardware(HardwareType.USB, {});
  }

  async usbConnect(devicePath: string): Promise<any> {
    return this._connectHardware(HardwareType.USB, {
      devicePath,
    });
  }

  async usbRead(devicePath: string, length: number): Promise<any> {
    return this._readHardware(HardwareType.USB, {
      devicePath,
      length,
    });
  }

  async usbWrite(devicePath: string, data: Uint8Array): Promise<any> {
    return this._writeHardware(HardwareType.USB, {
      devicePath,
      data: Array.from(data),
    });
  }

  // --- CAN Operations ---
  async canScan(): Promise<any> {
    return this._scanHardware(HardwareType.CAN, {});
  }

  async canConnect(interfaceName: string): Promise<any> {
    return this._connectHardware(HardwareType.CAN, {
      interface: interfaceName,
    });
  }

  async canReadPid(interfaceName: string, pid: number): Promise<any> {
    return this._readHardware(HardwareType.CAN, {
      interface: interfaceName,
      pid,
    });
  }

  async canSendMessage(
    interfaceName: string,
    id: number,
    data: Uint8Array,
  ): Promise<any> {
    return this._writeHardware(HardwareType.CAN, {
      interface: interfaceName,
      id,
      data: Array.from(data),
    });
  }

  // --- WiFi Operations ---
  async wifiScan(): Promise<any> {
    return this._scanHardware(HardwareType.WiFi, {});
  }

  async wifiConnect(ssid: string, password: string): Promise<any> {
    return this._connectHardware(HardwareType.WiFi, {
      ssid,
      password,
    });
  }

  async wifiDisconnect(): Promise<any> {
    return this._disconnectHardware(HardwareType.WiFi, {});
  }

  async wifiGetStatus(): Promise<any> {
    return this._getHardwareStatus(HardwareType.WiFi);
  }
}
