/**
 * Echte Geräte-Registry (kein Mock).
 *
 * Quellen:
 *  - Web Bluetooth: bereits berechtigte Geräte (navigator.bluetooth.getDevices)
 *  - WebUSB: bereits autorisierte Geräte (navigator.usb.getDevices)
 *  - Operator-Erfassung: manuell registrierte Geräte (persistiert)
 *  - QR-Kopplung: echte Kopplungs-Datensätze aus dem PairingPanel
 *
 * Ohne Hardware/Berechtigung liefert die Registry ehrlich eine leere
 * Liste — es werden keine Geräte erfunden.
 */

export type DeviceSource = 'web-bluetooth' | 'web-usb' | 'operator' | 'qr-pairing';

export interface RegistryDevice {
  id: string;
  name: string;
  source: DeviceSource;
  rssi: number | null;
  txPower: number | null;
  bound: boolean;
  method?: 'qr' | 'ble' | 'nfc' | 'wifi';
  addedAt: string;
  lastSeen: string;
}

export interface RegistryCapabilities {
  webBluetooth: boolean;
  webUsb: boolean;
  nfc: boolean;
}

const STORE_KEY = 'uhal.agent.devices';

function readStore(): RegistryDevice[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(STORE_KEY);
    return raw === null ? [] : (JSON.parse(raw) as RegistryDevice[]);
  } catch {
    return [];
  }
}

function writeStore(devices: RegistryDevice[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORE_KEY, JSON.stringify(devices));
  } catch {
    // Speicher voll o. ä. — Registry arbeitet dann ohne Persistenz weiter.
  }
}

type Listener = () => void;

export class DeviceRegistry {
  private listeners: Listener[] = [];

  subscribe(fn: Listener): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  private notify(): void {
    for (const l of this.listeners) l();
  }

  capabilities(): RegistryCapabilities {
    const nav: any = typeof navigator !== 'undefined' ? navigator : {};
    const win: any = typeof window !== 'undefined' ? window : {};
    return {
      webBluetooth: Boolean(nav.bluetooth),
      webUsb: Boolean(nav.usb),
      nfc: Boolean(win.NDEFReader),
    };
  }

  /** Persistierte Geräte (Operator-Erfassung + QR-Kopplungen). */
  persistedDevices(): RegistryDevice[] {
    return readStore();
  }

  /**
   * Echte Erkennung: berechtigte Web-Bluetooth-/WebUSB-Geräte plus
   * persistierte Einträge. Liefert ohne Hardware ehrlich nur die
   * persistierten Geräte.
   */
  async detect(): Promise<RegistryDevice[]> {
    const now = new Date().toISOString();
    const result: RegistryDevice[] = [];
    const caps = this.capabilities();

    if (caps.webBluetooth) {
      try {
        const devices: any[] = await (navigator as any).bluetooth.getDevices();
        for (const d of devices) {
          result.push({
            id: `bt_${d.id}`,
            name: d.name || 'BLE-Gerät',
            source: 'web-bluetooth',
            rssi: null,
            txPower: null,
            bound: true,
            addedAt: now,
            lastSeen: now,
          });
        }
      } catch {
        // getDevices nicht verfügbar → überspringen (nichts erfinden)
      }
    }

    if (caps.webUsb) {
      try {
        const devices: any[] = await (navigator as any).usb.getDevices();
        for (const d of devices) {
          result.push({
            id: `usb_${d.vendorId}_${d.productId}`,
            name: d.productName || 'USB-Gerät',
            source: 'web-usb',
            rssi: null,
            txPower: null,
            bound: true,
            addedAt: now,
            lastSeen: now,
          });
        }
      } catch {
        // WebUSB-Fehler → überspringen
      }
    }

    // Persistierte Geräte ergänzen (Operator/QR)
    for (const p of this.persistedDevices()) {
      if (!result.some((r) => r.id === p.id)) result.push(p);
    }
    return result;
  }

  /** Manuell erfasster Geräte-Eintrag (real: Operator-Eingabe, persistiert). */
  addOperatorDevice(input: { id: string; name: string }): RegistryDevice {
    const now = new Date().toISOString();
    const device: RegistryDevice = {
      id: input.id,
      name: input.name,
      source: 'operator',
      rssi: null,
      txPower: null,
      bound: false,
      addedAt: now,
      lastSeen: now,
    };
    const devices = this.persistedDevices().filter((d) => d.id !== device.id);
    devices.push(device);
    writeStore(devices);
    this.notify();
    return device;
  }

  /** Echte QR-Kopplung (Inhalt des QR-Codes wird zur Geräte-ID). */
  addQrDevice(input: { id: string; name: string; rssi: number | null; method?: 'qr' | 'ble' | 'nfc' | 'wifi' }): RegistryDevice {
    const now = new Date().toISOString();
    const device: RegistryDevice = {
      id: input.id,
      name: input.name,
      source: 'qr-pairing',
      rssi: input.rssi,
      txPower: null,
      bound: true,
      method: input.method ?? 'qr',
      addedAt: now,
      lastSeen: now,
    };
    const devices = this.persistedDevices().filter((d) => d.id !== device.id);
    devices.push(device);
    writeStore(devices);
    this.notify();
    return device;
  }

  removeDevice(id: string): void {
    writeStore(this.persistedDevices().filter((d) => d.id !== id));
    this.notify();
  }

  setBound(id: string, bound: boolean): void {
    const devices = this.persistedDevices().map((d) =>
      d.id === id ? { ...d, bound, lastSeen: new Date().toISOString() } : d,
    );
    writeStore(devices);
    this.notify();
  }

  setRssi(id: string, rssi: number): void {
    const devices = this.persistedDevices().map((d) =>
      d.id === id ? { ...d, rssi, lastSeen: new Date().toISOString() } : d,
    );
    writeStore(devices);
    this.notify();
  }

  boundCount(): number {
    return this.persistedDevices().filter((d) => d.bound).length;
  }
}

export const deviceRegistry = new DeviceRegistry();
