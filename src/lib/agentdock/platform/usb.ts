/**
 * AgentDock Plattform-USB — echte WebUSB-API.
 *
 * navigator.usb.getDevices() liefert nur Geräte, für die der Benutzer
 * bereits eine Berechtigung erteilt hat (echte Kopplung). Neue Geräte
 * werden über requestDevice() per System-Dialog gekoppelt.
 *
 * Im Android-WebView ist WebUSB nicht verfügbar (Android stellt WebUSB
 * ausschließlich Chrome bereit, nicht dem WebView). Der serielle
 * Dongle-Zugriff (VID/PID 0x2341/0x16C0) läuft daher host-seitig über
 * die PTY-Bridge (server/pty_bridge.py, siehe docs/hardware-setup.md);
 * das APK deklariert USB-Host + Geräte-Filter, damit Android beim
 * Anstecken die App anbietet.
 */

export interface UsbDeviceInfo {
  vendorId: number;
  productId: number;
  productName: string;
  manufacturerName: string;
  serialNumber: string;
  opened: boolean;
}

function usb(): any {
  return typeof navigator !== 'undefined' ? (navigator as any).usb : undefined;
}

function nativeRuntime(): boolean {
  const w = typeof window !== 'undefined' ? (window as any) : undefined;
  return w?.Capacitor?.isNativePlatform?.() === true;
}

function usbUnavailableError(): Error {
  if (nativeRuntime()) {
    return new Error(
      'WebUSB ist im Android-WebView nicht verfügbar — Dongles (0x2341/0x16C0) ' +
        'werden host-seitig über die PTY-Bridge angebunden (docs/hardware-setup.md)',
    );
  }
  return new Error('WebUSB nicht verfügbar');
}

export function usbSupported(): boolean {
  return Boolean(usb());
}

export async function usbListDevices(): Promise<UsbDeviceInfo[]> {
  const u = usb();
  if (!u) throw usbUnavailableError();
  const devices = await u.getDevices();
  return devices.map((d: any) => ({
    vendorId: d.vendorId,
    productId: d.productId,
    productName: d.productName || 'unbenannt',
    manufacturerName: d.manufacturerName || 'unbekannt',
    serialNumber: d.serialNumber || '',
    opened: Boolean(d.opened),
  }));
}

/** Neues USB-Gerät koppeln (System-Dialog, erfordert Benutzer-Geste). */
export async function usbRequestDevice(): Promise<UsbDeviceInfo> {
  const u = usb();
  if (!u) throw usbUnavailableError();
  try {
    const device = await u.requestDevice({ filters: [] });
    return {
      vendorId: device.vendorId,
      productId: device.productId,
      productName: device.productName || 'unbenannt',
      manufacturerName: device.manufacturerName || 'unbekannt',
      serialNumber: device.serialNumber || '',
      opened: Boolean(device.opened),
    };
  } catch (e: any) {
    if (e?.name === 'NotFoundError') {
      throw new Error('USB-Auswahl durch Benutzer abgebrochen (kein Gerät gewählt)');
    }
    throw e instanceof Error ? e : new Error(String(e));
  }
}
