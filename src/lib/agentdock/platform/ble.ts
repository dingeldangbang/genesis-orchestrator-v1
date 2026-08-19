/**
 * AgentDock Plattform-BLE — echte Web-Bluetooth-API.
 *
 * Web Bluetooth ist eine Benutzer-Geste: requestDevice() öffnet den
 * System-Geräteauswahl-Dialog und liefert nur tatsächlich gekoppelte
 * Geräte. Es werden keine Geräte erfunden; ohne API oder ohne
 * Benutzeraktion wird ein echter Fehler zurückgegeben.
 */

export const UHAL_BMS_SERVICE = '0000ffe0-0000-1000-8000-00805f9b34fb';
export const UHAL_BMS_CHARACTERISTIC = '0000ffe1-0000-1000-8000-00805f9b34fb';
export const BATTERY_SERVICE = '0000180f-0000-1000-8000-00805f9b34fb';

export interface BleDeviceInfo {
  id: string;
  name: string;
}

function bluetooth(): any {
  return typeof navigator !== 'undefined' ? (navigator as any).bluetooth : undefined;
}

export function bleSupported(): boolean {
  return Boolean(bluetooth());
}

export async function bleAvailability(): Promise<boolean> {
  const bt = bluetooth();
  if (!bt) return false;
  try {
    if (typeof bt.getAvailability === 'function') {
      return Boolean(await bt.getAvailability());
    }
  } catch {
    // getAvailability kann in manchen WebViews fehlschlagen.
  }
  return true;
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label}: Zeitüberschreitung nach ${ms} ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/** Bereits berechtigte Geräte auflisten (echte Kopplungen, keine Erfindung). */
export async function bleGrantedDevices(): Promise<BleDeviceInfo[]> {
  const bt = bluetooth();
  if (!bt) throw new Error('Web Bluetooth nicht verfügbar');
  if (typeof bt.getDevices !== 'function') {
    throw new Error('Web Bluetooth getDevices() nicht unterstützt');
  }
  const devices = await bt.getDevices();
  return devices.map((d: any) => ({ id: d.id, name: d.name || 'unbenanntes Gerät' }));
}

/**
 * Echter BLE-Scan über den System-Dialog (erfordert Benutzer-Geste).
 * Abbruch durch den Benutzer ist ein echter Fehler, kein Mock-Ergebnis.
 */
export async function bleRequestDevice(timeoutMs = 30000): Promise<BleDeviceInfo> {
  const bt = bluetooth();
  if (!bt) throw new Error('Web Bluetooth nicht verfügbar');
  try {
    const device: any = await withTimeout<any>(
      bt.requestDevice({
        acceptAllDevices: true,
        optionalServices: [UHAL_BMS_SERVICE, BATTERY_SERVICE],
      }),
      timeoutMs,
      'BLE-Geräteauswahl',
    );
    return { id: device.id, name: device.name || 'unbenanntes Gerät' };
  } catch (e: any) {
    if (e?.name === 'NotFoundError') {
      throw new Error('BLE-Scan durch Benutzer abgebrochen (kein Gerät gewählt)');
    }
    if (e?.name === 'SecurityError') {
      throw new Error('Web Bluetooth benötigt einen sicheren Kontext (HTTPS)');
    }
    throw e instanceof Error ? e : new Error(String(e));
  }
}

/** Echtes GATT-Read einer Characteristic (verbunden über berechtigte Geräte). */
export async function bleReadCharacteristic(
  deviceId: string,
  serviceUuid: string,
  characteristicUuid: string,
): Promise<{ bytes: number[]; hex: string }> {
  const bt = bluetooth();
  if (!bt) throw new Error('Web Bluetooth nicht verfügbar');
  if (typeof bt.getDevices !== 'function') {
    throw new Error('Web Bluetooth getDevices() nicht unterstützt');
  }
  const devices = await bt.getDevices();
  const device = devices.find((d: any) => d.id === deviceId);
  if (!device) {
    throw new Error(`BLE-Gerät ${deviceId} nicht gekoppelt – erst über BLE-Scan koppeln`);
  }
  const gatt = device.gatt;
  if (!gatt) throw new Error('Gerät unterstützt kein GATT');
  if (!gatt.connected) await gatt.connect();
  const service = await gatt.getPrimaryService(serviceUuid);
  const characteristic = await service.getCharacteristic(characteristicUuid);
  const value: DataView = await characteristic.readValue();
  const bytes: number[] = [];
  for (let i = 0; i < value.byteLength; i++) bytes.push(value.getUint8(i));
  const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ');
  return { bytes, hex };
}

/** Echtes GATT-Write. */
export async function bleWriteCharacteristic(
  deviceId: string,
  serviceUuid: string,
  characteristicUuid: string,
  bytes: number[],
): Promise<void> {
  const bt = bluetooth();
  if (!bt) throw new Error('Web Bluetooth nicht verfügbar');
  if (typeof bt.getDevices !== 'function') {
    throw new Error('Web Bluetooth getDevices() nicht unterstützt');
  }
  const devices = await bt.getDevices();
  const device = devices.find((d: any) => d.id === deviceId);
  if (!device) {
    throw new Error(`BLE-Gerät ${deviceId} nicht gekoppelt – erst über BLE-Scan koppeln`);
  }
  const gatt = device.gatt;
  if (!gatt) throw new Error('Gerät unterstützt kein GATT');
  if (!gatt.connected) await gatt.connect();
  const service = await gatt.getPrimaryService(serviceUuid);
  const characteristic = await service.getCharacteristic(characteristicUuid);
  await characteristic.writeValue(Uint8Array.from(bytes));
}
