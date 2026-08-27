/**
 * AgentDock Plattform-BLE — echte Kopplung auf Web UND nativ (APK).
 *
 * Feature-Detection mit ehrlichem Fallback (kein Mock, keine Erfindung):
 *
 *   1. Web Bluetooth (navigator.bluetooth) — Desktop-Browser/Chrome.
 *      requestDevice() öffnet den System-Geräteauswahl-Dialog und liefert
 *      nur tatsächlich gekoppelte Geräte.
 *   2. Capacitor-BLE-Plugin (@capacitor-community/bluetooth-le) — im
 *      Android-APK ist Web Bluetooth im WebView nicht verfügbar; die
 *      native Bridge nutzt den echten Android-Bluetooth-Stack inkl.
 *      Runtime-Permissions (BLUETOOTH_SCAN/CONNECT, Android 12+).
 *   3. Kein Backend → klare Fehlermeldung.
 *
 * Die exportierte API-Fläche ist für beide Backends identisch, damit
 * Aufrufer (UhalTools, UhalHardwareTools, Regelwerk-Gerätebindung)
 * nichts ändern müssen.
 */

export const UHAL_BMS_SERVICE = '0000ffe0-0000-1000-8000-00805f9b34fb';
export const UHAL_BMS_CHARACTERISTIC = '0000ffe1-0000-1000-8000-00805f9b34fb';
export const BATTERY_SERVICE = '0000180f-0000-1000-8000-00805f9b34fb';

export interface BleDeviceInfo {
  id: string;
  name: string;
}

/** Aktives Backend (diagnostisch, z. B. für den Capability-Report). */
export type BleBackend = 'web-bluetooth' | 'capacitor-native' | 'none';

function webBluetooth(): any {
  return typeof navigator !== 'undefined' ? (navigator as any).bluetooth : undefined;
}

function isNativeRuntime(): boolean {
  // Gleiche Erkennung wie capabilities.ts — ohne statischen Import,
  // damit das Web-Bundle unabhängig vom Plugin bleibt.
  const w = typeof window !== 'undefined' ? (window as any) : undefined;
  return w?.Capacitor?.isNativePlatform?.() === true;
}

export function activeBleBackend(): BleBackend {
  if (webBluetooth()) return 'web-bluetooth';
  if (isNativeRuntime()) return 'capacitor-native';
  return 'none';
}

export function bleSupported(): boolean {
  return activeBleBackend() !== 'none';
}

/* ------------------------------------------------------------------ */
/* Native Bridge (Capacitor)                                          */
/* ------------------------------------------------------------------ */

/**
 * Auf Android ist die deviceId die BLE-MAC-Adresse — dort kann direkt
 * verbunden werden. Die in dieser App gewählten Geräte werden persistiert
 * (entspricht „bereits gekoppelte Geräte“ des Web-Backends); die echte
 * Erreichbarkeit wird bei jedem GATT-Zugriff vom OS erzwungen.
 */
const NATIVE_DEVICES_KEY = 'agentdock.ble.nativeDevices';

interface StoredBleDevice {
  id: string;
  name: string;
  boundAt: number;
}

function loadNativeDevices(): BleDeviceInfo[] {
  try {
    const w = typeof window !== 'undefined' ? (window as any) : undefined;
    const raw = w?.localStorage?.getItem(NATIVE_DEVICES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((d: any) => d && typeof d.id === 'string')
      .map((d: any) => ({ id: d.id, name: typeof d.name === 'string' ? d.name : 'unbenanntes Gerät' }));
  } catch {
    return [];
  }
}

function saveNativeDevice(info: BleDeviceInfo): void {
  try {
    const w = typeof window !== 'undefined' ? (window as any) : undefined;
    if (!w?.localStorage) return;
    const existing = (() => {
      try {
        const raw = w.localStorage.getItem(NATIVE_DEVICES_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    })();
    const next: StoredBleDevice[] = [
      { id: info.id, name: info.name, boundAt: Date.now() },
      ...existing.filter((d: any) => d?.id !== info.id),
    ].slice(0, 32);
    w.localStorage.setItem(NATIVE_DEVICES_KEY, JSON.stringify(next));
  } catch {
    // Persistenz ist Best-Effort; die Kopplung selbst bleibt echt.
  }
}

let nativeClientPromise: Promise<any> | null = null;

/**
 * Initialisiert die native Bridge (einmalig). initialize() fordert auf
 * Android die Runtime-Permissions an; bei Ablehnung wird der Versuch
 * zurückgesetzt, damit der Benutzer es erneut versuchen kann.
 */
function nativeBle(): Promise<any> {
  if (!nativeClientPromise) {
    nativeClientPromise = import('@capacitor-community/bluetooth-le')
      .then(async (mod) => {
        await mod.BleClient.initialize();
        return mod.BleClient;
      })
      .catch((e) => {
        nativeClientPromise = null;
        throw e;
      });
  }
  return nativeClientPromise;
}

function nativeUnavailableError(): Error {
  return new Error(
    'Native BLE-Plugin nicht initialisierbar (Berechtigung verweigert oder Bluetooth deaktiviert)',
  );
}

/* ------------------------------------------------------------------ */
/* Allgemeine Hilfen                                                  */
/* ------------------------------------------------------------------ */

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

function dataViewToResult(value: DataView): { bytes: number[]; hex: string } {
  const bytes: number[] = [];
  for (let i = 0; i < value.byteLength; i++) bytes.push(value.getUint8(i));
  const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ');
  return { bytes, hex };
}

/* ------------------------------------------------------------------ */
/* Öffentliche API (identisch für beide Backends)                     */
/* ------------------------------------------------------------------ */

export async function bleAvailability(): Promise<boolean> {
  if (webBluetooth()) {
    try {
      const bt = webBluetooth();
      if (typeof bt.getAvailability === 'function') {
        return Boolean(await bt.getAvailability());
      }
    } catch {
      // getAvailability kann in manchen WebViews fehlschlagen.
    }
    return true;
  }
  if (isNativeRuntime()) {
    try {
      const client = await nativeBle();
      return Boolean(await client.isEnabled());
    } catch {
      return false;
    }
  }
  return false;
}

/** Bereits berechtigte/gebundene Geräte auflisten (echte Kopplungen, keine Erfindung). */
export async function bleGrantedDevices(): Promise<BleDeviceInfo[]> {
  if (webBluetooth()) {
    const bt = webBluetooth();
    if (typeof bt.getDevices !== 'function') {
      throw new Error('Web Bluetooth getDevices() nicht unterstützt');
    }
    const devices = await bt.getDevices();
    return devices.map((d: any) => ({ id: d.id, name: d.name || 'unbenanntes Gerät' }));
  }
  if (isNativeRuntime()) {
    const known = loadNativeDevices();
    if (known.length === 0) return [];
    try {
      const client = await nativeBle();
      // getDevices liefert auf iOS/Web nur noch bekannte Peripherals
      // zurück; auf Android (MAC als ID) ist die Liste direkt nutzbar.
      const devices = await client.getDevices(known.map((d) => d.id));
      const byId = new Map(known.map((d) => [d.id, d]));
      return devices.map((d: any) => ({
        id: d.deviceId,
        name: d.name || byId.get(d.deviceId)?.name || 'unbenanntes Gerät',
      }));
    } catch {
      // Ohne Permissions/Bluetooth ehrlich leer statt Fehler werfen —
      // der Aufrufer zeigt den Verbindungsstatus separat an.
      return [];
    }
  }
  throw new Error('BLE nicht verfügbar (weder Web Bluetooth noch native Bridge)');
}

/**
 * Echter BLE-Scan über den System-Dialog (erfordert Benutzer-Geste).
 * Abbruch durch den Benutzer ist ein echter Fehler, kein Mock-Ergebnis.
 */
export async function bleRequestDevice(timeoutMs = 30000): Promise<BleDeviceInfo> {
  if (webBluetooth()) {
    const bt = webBluetooth();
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
  if (isNativeRuntime()) {
    const client = await nativeBle().catch(() => {
      throw nativeUnavailableError();
    });
    try {
      const device: any = await withTimeout<any>(
        client.requestDevice({
          optionalServices: [UHAL_BMS_SERVICE, BATTERY_SERVICE],
        }),
        timeoutMs,
        'BLE-Geräteauswahl',
      );
      const info: BleDeviceInfo = { id: device.deviceId, name: device.name || 'unbenanntes Gerät' };
      saveNativeDevice(info);
      return info;
    } catch (e: any) {
      const msg = String(e?.message ?? e ?? '');
      if (/cancel/i.test(msg)) {
        throw new Error('BLE-Scan durch Benutzer abgebrochen (kein Gerät gewählt)');
      }
      throw e instanceof Error ? e : new Error(msg);
    }
  }
  throw new Error(
    'BLE nicht verfügbar: Web Bluetooth fehlt und keine native Bridge (im APK: Capacitor-Plugin prüfen)',
  );
}

/** Echtes GATT-Read einer Characteristic. */
export async function bleReadCharacteristic(
  deviceId: string,
  serviceUuid: string,
  characteristicUuid: string,
): Promise<{ bytes: number[]; hex: string }> {
  if (webBluetooth()) {
    if (typeof webBluetooth().getDevices !== 'function') {
      throw new Error('Web Bluetooth getDevices() nicht unterstützt');
    }
    const devices = await webBluetooth().getDevices();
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
    return dataViewToResult(value);
  }
  if (isNativeRuntime()) {
    const client = await nativeBle();
    await client.connect(deviceId, undefined, { timeout: 15000 });
    const value: DataView = await client.read(deviceId, serviceUuid, characteristicUuid, {
      timeout: 15000,
    });
    return dataViewToResult(value);
  }
  throw new Error('BLE nicht verfügbar (weder Web Bluetooth noch native Bridge)');
}

/** Echtes GATT-Write. */
export async function bleWriteCharacteristic(
  deviceId: string,
  serviceUuid: string,
  characteristicUuid: string,
  bytes: number[],
): Promise<void> {
  if (webBluetooth()) {
    if (typeof webBluetooth().getDevices !== 'function') {
      throw new Error('Web Bluetooth getDevices() nicht unterstützt');
    }
    const devices = await webBluetooth().getDevices();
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
    return;
  }
  if (isNativeRuntime()) {
    const client = await nativeBle();
    await client.connect(deviceId, undefined, { timeout: 15000 });
    const value = new DataView(Uint8Array.from(bytes).buffer);
    await client.write(deviceId, serviceUuid, characteristicUuid, value, { timeout: 15000 });
    return;
  }
  throw new Error('BLE nicht verfügbar (weder Web Bluetooth noch native Bridge)');
}
