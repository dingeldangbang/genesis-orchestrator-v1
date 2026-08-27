import { activeBleBackend } from './ble';

/**
 * AgentDock Plattform-Fähigkeiten (Capabilities).
 *
 * Echte Feature-Erkennung der Laufzeitumgebung (Browser / Capacitor-WebView).
 * Nichts wird simuliert: was die Plattform nicht kann, wird als
 * `requiresNative` gemeldet (MethodChannel-Brücke com.uhal.hardware).
 */

export interface PlatformCapabilities {
  runtime: 'capacitor-native' | 'browser' | 'unbekannt';
  webBluetooth: boolean;
  /**
   * Aktives BLE-Backend: 'web-bluetooth' (Browser) oder
   * 'capacitor-native' (APK — Web Bluetooth fehlt im WebView, die
   * native Bridge übernimmt). 'none' = wirklich kein BLE.
   */
  bleBackend: 'web-bluetooth' | 'capacitor-native' | 'none';
  webUsb: boolean;
  webNfc: boolean;
  networkInformation: boolean;
  storage: boolean;
  secureContext: boolean;
}

function nav(): any {
  return typeof navigator !== 'undefined' ? navigator : undefined;
}

function win(): any {
  return typeof window !== 'undefined' ? window : undefined;
}

export function detectCapabilities(): PlatformCapabilities {
  const n = nav();
  const w = win();
  const capacitor = w?.Capacitor;

  let runtime: PlatformCapabilities['runtime'] = 'unbekannt';
  if (capacitor?.isNativePlatform?.() === true) {
    runtime = 'capacitor-native';
  } else if (w) {
    runtime = 'browser';
  }

  let storage = false;
  try {
    storage = Boolean(w?.localStorage);
    if (storage) {
      const k = '__uhal_probe__';
      w.localStorage.setItem(k, '1');
      w.localStorage.removeItem(k);
    }
  } catch {
    storage = false;
  }

  return {
    runtime,
    webBluetooth: Boolean(n?.bluetooth),
    bleBackend: activeBleBackend(),
    webUsb: Boolean(n?.usb),
    webNfc: Boolean(w?.NDEFReader),
    networkInformation: Boolean(n?.connection),
    storage,
    secureContext: Boolean(w?.isSecureContext),
  };
}

/** Menschengerechte Beschreibung, warum ein Zugriff nativ erfolgen muss. */
export function nativeRequirement(area: string): string {
  const map: Record<string, string> = {
    can: 'CAN-Bus-Zugriff erfordert die native UHAL-Brücke (MethodChannel com.uhal.hardware: canConnect/canReadPid/canSendMessage) – Browser/WebView hat keinen CAN-Zugriff.',
    adb: 'ADB erfordert einen Host-Prozess bzw. die native UHAL-Brücke (adbConnect/adbShell) – aus dem WebView nicht möglich.',
    mdns: 'mDNS/Multicast-DNS erfordert native Sockets (Bridge: mdnsDiscover) – Browser dürfen keine Multicast-Pakete senden.',
    hv: 'HV-Messung erfordert native Mess-Hardware über die UHAL-Brücke – ohne Hardware keine Messwerte (Operator-Messwerte können als Parameter übergeben werden).',
    wifi_connect: 'Das Verbinden mit einem WLAN-SSID erfordert die native WiFi-Bridge (wifiConnect) – Browser dürfen WLAN-Verbindungen nicht umschalten.',
    wifi_ssid_scan: 'Die Enumeration sichtbarer SSIDs erfordert die native WiFi-Bridge (wifiScan) – Web-APIs liefern nur den eigenen Verbindungsstatus.',
  };
  return map[area] ?? `Erfordert native UHAL-Brücke: ${area}`;
}
