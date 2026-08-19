/**
 * Fleet – Gezielte Programmierung & Konfiguration von Netzwerkgeräten.
 *
 * Unterstützte Gerätetypen (Spezifikation):
 *   - BLE_TOKEN   (nRF52840 Akku-Token)
 *   - POLAR_H10   (Polar Herzfrequenzmesser, Heart Rate Service 0x180D)
 *   - MATTER      (Matter/Thread-Gerät)
 *   - GENERIC_BLE (sonstige BLE-Geräte)
 *
 * Die Konfiguration wird als GATT-Schreibliste erzeugt; das tatsächliche
 * Schreiben erfolgt über die reale BLE-Brücke (Web Bluetooth / Native).
 */

export type ProvisionDeviceType = 'BLE_TOKEN' | 'POLAR_H10' | 'MATTER' | 'GENERIC_BLE';

export interface DeviceConfig {
  type: ProvisionDeviceType;
  mac: string;
  /** Advertising-Intervall (ms), nur BLE_TOKEN */
  advertisingIntervalMs?: number;
  /** Sendeleistung (dBm), nur BLE_TOKEN */
  txPowerDbm?: number;
  batteryType?: string;
  /** Device Name (BLE GATT 0x2A00) */
  deviceName?: string;
  /** Messintervall (Hz), nur POLAR_H10 */
  measurementHz?: number;
  /** Netzwerk-Credentials, nur MATTER */
  networkCredentials?: { type: 'wifi' | 'thread'; ssid?: string; psk?: string };
}

/** GATT-Konstanten (Bluetooth SIG). */
export const GATT_DEVICE_NAME_CHAR = '00002a00-0000-1000-8000-00805f9b34fb';
export const GATT_HEART_RATE_SERVICE = '0000180d-0000-1000-8000-00805f9b34fb';
export const GATT_HEART_RATE_MEASUREMENT_CHAR = '00002a37-0000-1000-8000-00805f9b34fb';
export const GATT_BATTERY_SERVICE = '0000180f-0000-1000-8000-00805f9b34fb';
export const GATT_BATTERY_LEVEL_CHAR = '00002a19-0000-1000-8000-00805f9b34fb';

export interface ConfigValidationResult {
  ok: boolean;
  errors: string[];
}

export function validateDeviceConfig(config: DeviceConfig): ConfigValidationResult {
  const errors: string[] = [];
  if (!config.mac || !/^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(config.mac)) {
    errors.push('Ungültige MAC-Adresse');
  }
  switch (config.type) {
    case 'BLE_TOKEN':
      if (config.advertisingIntervalMs !== undefined && (config.advertisingIntervalMs < 100 || config.advertisingIntervalMs > 10000)) {
        errors.push('Advertising-Intervall muss zwischen 100 ms und 10 s liegen');
      }
      if (config.txPowerDbm !== undefined && (config.txPowerDbm < -20 || config.txPowerDbm > 4)) {
        errors.push('TX Power muss zwischen -20 dBm und +4 dBm liegen');
      }
      break;
    case 'POLAR_H10':
      if (config.measurementHz !== undefined && (config.measurementHz < 1 || config.measurementHz > 100)) {
        errors.push('Messintervall muss zwischen 1 Hz und 100 Hz liegen');
      }
      break;
    case 'MATTER':
      if (!config.networkCredentials) {
        errors.push('Matter-Gerät benötigt Netzwerk-Credentials');
      } else if (config.networkCredentials.type === 'wifi' && !config.networkCredentials.ssid) {
        errors.push('Wi-Fi-Credentials benötigen eine SSID');
      }
      break;
    case 'GENERIC_BLE':
      break;
  }
  return { ok: errors.length === 0, errors };
}

export interface GattWrite {
  service: string;
  characteristic: string;
  description: string;
  /** Hex-Darstellung des Wertes */
  valueHex: string;
}

/**
 * Erzeugt die GATT-Schreibliste für eine Konfiguration.
 * Das tatsächliche Schreiben übernimmt die BLE-Brücke.
 */
export function buildGattWrites(config: DeviceConfig): GattWrite[] {
  const writes: GattWrite[] = [];
  if (config.deviceName) {
    const hex = Array.from(new TextEncoder().encode(config.deviceName))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    writes.push({
      service: '00001800-0000-1000-8000-00805f9b34fb', // Generic Access
      characteristic: GATT_DEVICE_NAME_CHAR,
      description: `Device Name → "${config.deviceName}"`,
      valueHex: hex,
    });
  }
  if (config.type === 'BLE_TOKEN') {
    if (config.advertisingIntervalMs !== undefined) {
      writes.push({
        service: 'vendor',
        characteristic: 'ADVERTISING_INTERVAL',
        description: `Advertising-Intervall → ${config.advertisingIntervalMs} ms`,
        valueHex: config.advertisingIntervalMs.toString(16).padStart(4, '0'),
      });
    }
    if (config.txPowerDbm !== undefined) {
      writes.push({
        service: 'vendor',
        characteristic: 'TX_POWER',
        description: `TX Power → ${config.txPowerDbm} dBm`,
        valueHex: (config.txPowerDbm & 0xff).toString(16).padStart(2, '0'),
      });
    }
    if (config.batteryType) {
      const hex = Array.from(new TextEncoder().encode(config.batteryType))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      writes.push({
        service: 'vendor',
        characteristic: 'BATTERY_TYPE',
        description: `Batterie-Typ → ${config.batteryType}`,
        valueHex: hex,
      });
    }
  }
  return writes;
}

/** Erkennt den Gerätetyp aus einem QR-Payload (Heuristik, deterministisch). */
export function detectDeviceType(payload: Record<string, unknown>): ProvisionDeviceType {
  const name = String(payload.name ?? '').toUpperCase();
  const deviceType = String(payload.device_type ?? '').toUpperCase();
  if (deviceType.includes('MATTER') || payload.ver === 'v1' || payload.transport === 'ble') {
    if (name.includes('PROV_') || payload.pop !== undefined) return 'MATTER';
  }
  if (name.includes('POLAR') || deviceType.includes('POLAR')) return 'POLAR_H10';
  if (payload.token_id !== undefined && payload.company_id !== undefined) return 'BLE_TOKEN';
  if (deviceType.includes('MATTER')) return 'MATTER';
  return 'GENERIC_BLE';
}
