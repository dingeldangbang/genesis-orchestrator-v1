import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Native Bridge mit gefaktem Capacitor-BLE-Plugin (Android-Verhalten).
vi.mock('@capacitor-community/bluetooth-le', () => {
  const state = {
    initialized: 0,
    connectCalls: [] as string[],
    readValue: new DataView(new Uint8Array([0xde, 0xad, 0xbe, 0xef]).buffer),
    writeValues: [] as DataView[],
  };
  return {
    BleClient: {
      _state: state,
      initialize: vi.fn(async () => {
        state.initialized += 1;
      }),
      isEnabled: vi.fn(async () => true),
      requestDevice: vi.fn(async (opts?: any) => {
        if (opts && opts.optionalServices === null) throw new Error('bad options');
        return { deviceId: 'AA:BB:CC:DD:EE:FF', name: 'UHAL BMS' };
      }),
      getDevices: vi.fn(async (ids: string[]) => ids.map((id) => ({ deviceId: id }))),
      connect: vi.fn(async (deviceId: string) => {
        state.connectCalls.push(deviceId);
      }),
      read: vi.fn(async () => state.readValue),
      write: vi.fn(async (_d: string, _s: string, _c: string, value: DataView) => {
        state.writeValues.push(value);
      }),
    },
  };
});

import {
  BATTERY_SERVICE,
  UHAL_BMS_CHARACTERISTIC,
  UHAL_BMS_SERVICE,
  activeBleBackend,
  bleAvailability,
  bleGrantedDevices,
  bleReadCharacteristic,
  bleRequestDevice,
  bleSupported,
  bleWriteCharacteristic,
} from './ble';

const NATIVE_DEVICES_KEY = 'agentdock.ble.nativeDevices';

function resetEnvironment(): void {
  delete (window as any).Capacitor;
  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: undefined });
  window.localStorage.clear();
}

function makeNative(): void {
  (window as any).Capacitor = { isNativePlatform: () => true };
}

beforeEach(resetEnvironment);
afterEach(resetEnvironment);

describe('Plattform-BLE – Feature-Detection (ehrlicher Fallback)', () => {
  it('ohne Web Bluetooth und ohne native Laufzeit: kein Backend', () => {
    expect(activeBleBackend()).toBe('none');
    expect(bleSupported()).toBe(false);
  });

  it('Browser mit Web Bluetooth nutzt das Web-Backend', () => {
    Object.defineProperty(navigator, 'bluetooth', {
      configurable: true,
      value: { getAvailability: async () => true },
    });
    expect(activeBleBackend()).toBe('web-bluetooth');
    expect(bleSupported()).toBe(true);
  });

  it('Capacitor-WebView (APK) nutzt die native Bridge, Web Bluetooth hat Vorrang im Browser', () => {
    makeNative();
    expect(activeBleBackend()).toBe('capacitor-native');
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: {} });
    expect(activeBleBackend()).toBe('web-bluetooth');
  });

  it('bleAvailability: false ohne jedes Backend', async () => {
    expect(await bleAvailability()).toBe(false);
  });

  it('bleRequestDevice ohne Backend wirft eine klare Fehlermeldung (kein Mock)', async () => {
    await expect(bleRequestDevice()).rejects.toThrowError(/BLE nicht verfügbar/);
  });

  it('bleGrantedDevices ohne Backend wirft (Aufrufer zeigt Status separat)', async () => {
    await expect(bleGrantedDevices()).rejects.toThrowError(/BLE nicht verfügbar/);
  });
});

describe('Plattform-BLE – native Capacitor-Brücke (APK)', () => {
  it('bleAvailability initialisiert das Plugin und prüft isEnabled', async () => {
    makeNative();
    expect(await bleAvailability()).toBe(true);
    const { BleClient } = await import('@capacitor-community/bluetooth-le');
    expect((BleClient as any).initialize).toHaveBeenCalled();
    expect((BleClient as any).isEnabled).toHaveBeenCalled();
  });

  it('bleRequestDevice wählt über den System-Dialog und persistiert die Kopplung', async () => {
    makeNative();
    const device = await bleRequestDevice();
    expect(device).toEqual({ id: 'AA:BB:CC:DD:EE:FF', name: 'UHAL BMS' });
    const stored = JSON.parse(window.localStorage.getItem(NATIVE_DEVICES_KEY)!);
    expect(stored[0].id).toBe('AA:BB:CC:DD:EE:FF');
  });

  it('bleGrantedDevices listet persistierte Kopplungen über getDevices', async () => {
    makeNative();
    await bleRequestDevice();
    const devices = await bleGrantedDevices();
    expect(devices).toEqual([{ id: 'AA:BB:CC:DD:EE:FF', name: 'UHAL BMS' }]);
  });

  it('bleGrantedDevices ist ohne Kopplung leer (keine Erfindung)', async () => {
    makeNative();
    expect(await bleGrantedDevices()).toEqual([]);
  });

  it('bleReadCharacteristic verbindet, liest und liefert Bytes + Hex', async () => {
    makeNative();
    await bleRequestDevice();
    const result = await bleReadCharacteristic(
      'AA:BB:CC:DD:EE:FF',
      UHAL_BMS_SERVICE,
      UHAL_BMS_CHARACTERISTIC,
    );
    expect(result.bytes).toEqual([0xde, 0xad, 0xbe, 0xef]);
    expect(result.hex).toBe('de ad be ef');
    const { BleClient } = await import('@capacitor-community/bluetooth-le');
    expect((BleClient as any).connect).toHaveBeenCalledWith('AA:BB:CC:DD:EE:FF', undefined, {
      timeout: 15000,
    });
    expect((BleClient as any).read).toHaveBeenCalledWith(
      'AA:BB:CC:DD:EE:FF',
      UHAL_BMS_SERVICE,
      UHAL_BMS_CHARACTERISTIC,
      { timeout: 15000 },
    );
  });

  it('bleWriteCharacteristic überträgt echte Bytes als DataView', async () => {
    makeNative();
    await bleRequestDevice();
    await bleWriteCharacteristic('AA:BB:CC:DD:EE:FF', BATTERY_SERVICE, '00002a19-0000-1000-8000-00805f9b34fb', [1, 2, 3]);
    const { BleClient } = await import('@capacitor-community/bluetooth-le');
    const state = (BleClient as any)._state;
    expect(state.writeValues).toHaveLength(1);
    expect(Array.from(new Uint8Array(state.writeValues[0].buffer))).toEqual([1, 2, 3]);
  });
});

describe('Plattform-BLE – UUID-Konstanten', () => {
  it('UHAL-BMS-Service/Characteristic und Battery-Service sind volle UUIDs', () => {
    expect(UHAL_BMS_SERVICE).toBe('0000ffe0-0000-1000-8000-00805f9b34fb');
    expect(UHAL_BMS_CHARACTERISTIC).toBe('0000ffe1-0000-1000-8000-00805f9b34fb');
    expect(BATTERY_SERVICE).toBe('0000180f-0000-1000-8000-00805f9b34fb');
  });
});
