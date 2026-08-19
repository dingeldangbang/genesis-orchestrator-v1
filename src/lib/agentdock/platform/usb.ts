/**
 * AgentDock Plattform-USB — echte WebUSB-API.
 *
 * navigator.usb.getDevices() liefert nur Geräte, für die der Benutzer
 * bereits eine Berechtigung erteilt hat (echte Kopplung). Neue Geräte
 * werden über requestDevice() per System-Dialog gekoppelt.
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

export function usbSupported(): boolean {
  return Boolean(usb());
}

export async function usbListDevices(): Promise<UsbDeviceInfo[]> {
  const u = usb();
  if (!u) throw new Error('WebUSB nicht verfügbar');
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
  if (!u) throw new Error('WebUSB nicht verfügbar');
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
