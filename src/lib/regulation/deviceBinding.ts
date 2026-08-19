/**
 * Regelwerk – EDM-Gerätebindung (real).
 *
 * Keine einfache Benutzbarkeit durch Dritte: das Programm kann erst
 * genutzt werden, wenn das EDM-Gerät (Honeywell CT45P-X0N) gebunden
 * wurde. Bindung über echten Gerätenachweis:
 *   1. Web-Bluetooth-Kopplung (echtes Pairing mit dem Gerät), oder
 *   2. Gerätecode-Werksangabe + echte Laufzeit-Gerätekennung
 *      (Capacitor-UUID auf dem Gerät / Browser-Fingerprint-Hash),
 *      gemeinsam SHA-256-gebunden.
 */

import { sha256Hex } from '../spatial/sha256';
import { bleGrantedDevices, bleSupported } from '../agentdock/platform/ble';
import { detectCapabilities } from '../agentdock/platform/capabilities';

export interface DeviceBinding {
  bindingId: string; // SHA-256-Gemisch (anonymisiert)
  deviceCode: string; // Werks-Gerätecode (z. B. Seriennummer CT45P)
  method: 'ble-pairing' | 'device-code';
  bleDeviceId?: string;
  runtimeId: string; // echte Laufzeit-Kennung (gekürzt/gehasht)
  boundAt: string;
}

/** Echte Laufzeit-Gerätekennung ermitteln (Capacitor-UUID oder Browser-Hash). */
export async function detectRuntimeId(): Promise<string> {
  try {
    const { Device } = await import('@capacitor/device');
    const info = await Device.getId();
    if (info?.identifier) return `cap:${info.identifier}`;
  } catch {
    // Capacitor-Device nicht verfügbar → Browser-Merkmale nutzen.
  }
  if (typeof navigator !== 'undefined') {
    const scr: any = typeof screen !== 'undefined' ? screen : undefined;
    const source = [
      navigator.userAgent,
      navigator.language,
      String((navigator as any).hardwareConcurrency ?? ''),
      String(scr?.width ?? '') + 'x' + String(scr?.height ?? ''),
    ].join('|');
    const hash = await sha256Hex(source);
    return `web:${hash.slice(0, 16)}`;
  }
  return 'unknown';
}

export async function bindByDeviceCode(deviceCode: string): Promise<DeviceBinding> {
  const code = deviceCode.trim();
  if (code.length < 4) {
    throw new Error('Gerätecode zu kurz – Werksangabe des EDM-Geräts erforderlich (min. 4 Zeichen).');
  }
  const runtimeId = await detectRuntimeId();
  const bindingId = await sha256Hex(`${code}|${runtimeId}|edm-binding`);
  return {
    bindingId: `EDM_${bindingId.slice(0, 20)}`,
    deviceCode: code,
    method: 'device-code',
    runtimeId,
    boundAt: new Date().toISOString(),
  };
}

/** Bindung über echtes BLE-Pairing (System-Dialog, Benutzer-Geste). */
export async function bindByBlePairing(deviceCode: string): Promise<DeviceBinding> {
  if (!bleSupported()) {
    throw new Error('Web Bluetooth nicht verfügbar – Bindung über Gerätecode verwenden.');
  }
  const { bleRequestDevice } = await import('../agentdock/platform/ble');
  const picked = await bleRequestDevice();
  const runtimeId = await detectRuntimeId();
  const bindingId = await sha256Hex(`${deviceCode}|${picked.id}|${runtimeId}|edm-ble`);
  return {
    bindingId: `EDM_${bindingId.slice(0, 20)}`,
    deviceCode: deviceCode.trim() || picked.name,
    method: 'ble-pairing',
    bleDeviceId: picked.id,
    runtimeId,
    boundAt: new Date().toISOString(),
  };
}

/**
 * Präsenznachweis: ist das gebundene Gerät aktuell erreichbar?
 * Bei BLE-Bindung echtes Pairing prüfen; bei Code-Bindung die
 * Laufzeit-Kennung vergleichen (Gerät = diese Laufzeitumgebung).
 */
export async function verifyPresence(binding: DeviceBinding): Promise<{ present: boolean; detail: string }> {
  if (binding.method === 'ble-pairing' && binding.bleDeviceId) {
    if (!bleSupported()) {
      return { present: false, detail: 'Web Bluetooth nicht verfügbar – Präsenz des EDM-Geräts nicht prüfbar.' };
    }
    try {
      const granted = await bleGrantedDevices();
      const found = granted.some((d) => d.id === binding.bleDeviceId);
      return found
        ? { present: true, detail: `EDM-Gerät gekoppelt und präsent (${binding.deviceCode}).` }
        : { present: false, detail: 'EDM-Gerät nicht mehr gekoppelt – Präsenznachweis fehlgeschlagen.' };
    } catch (e) {
      return { present: false, detail: `Präsenzprüfung fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}` };
    }
  }
  const runtimeId = await detectRuntimeId();
  const caps = detectCapabilities();
  const present = runtimeId === binding.runtimeId;
  return present
    ? { present: true, detail: `EDM-Gerät über Laufzeit-Kennung verifiziert (${caps.runtime}).` }
    : { present: false, detail: 'Laufzeit-Kennung stimmt nicht mit der Bindung überein (anderes Gerät).' };
}
