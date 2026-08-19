/**
 * RollerGuard Pro – Whitelist-Galerie.
 *
 * Verfolgte Geräte mit Kurzname, Icon und individuellen Einstellungen
 * (Push-Benachrichtigung, aktiv). Persistiert.
 */

const STORE_KEY = 'rollerguard.whitelist';

export interface WhitelistDevice {
  id: string;
  shortName: string;
  icon: string; // Emoji
  mac?: string;
  pushEnabled: boolean;
  active: boolean;
  /** Individueller Alarmton (laut/leise/aus) */
  alertSound: 'laut' | 'leise' | 'aus';
  /** Vibration bei Fund */
  vibration: boolean;
  createdAt: string;
}

function loadDevices(): WhitelistDevice[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(STORE_KEY);
    const list = raw === null ? [] : (JSON.parse(raw) as WhitelistDevice[]);
    // Migration: ältere Einträge ohne Alarm-Felder ergänzen
    return list.map((d) => ({
      ...d,
      alertSound: d.alertSound ?? 'laut',
      vibration: d.vibration ?? true,
    }));
  } catch {
    return [];
  }
}

function saveDevices(devices: WhitelistDevice[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORE_KEY, JSON.stringify(devices));
  } catch {
    /* ignorieren */
  }
}

export const DEVICE_ICONS = ['🛴', '📱', '🏷️', '🔑', '🚲', '🚗', '🎒', '🧳'];

export class WhitelistStore {
  list(): WhitelistDevice[] {
    return loadDevices();
  }

  add(input: { shortName: string; icon?: string; mac?: string }): WhitelistDevice {
    const device: WhitelistDevice = {
      id: `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      shortName: input.shortName,
      icon: input.icon ?? '🛴',
      mac: input.mac,
      pushEnabled: true,
      active: true,
      alertSound: 'laut',
      vibration: true,
      createdAt: new Date().toISOString(),
    };
    const devices = loadDevices();
    devices.push(device);
    saveDevices(devices);
    return device;
  }

  update(id: string, patch: Partial<Omit<WhitelistDevice, 'id' | 'createdAt'>>): void {
    const devices = loadDevices().map((d) => (d.id === id ? { ...d, ...patch } : d));
    saveDevices(devices);
  }

  remove(id: string): void {
    saveDevices(loadDevices().filter((d) => d.id !== id));
  }

  activeDevices(): WhitelistDevice[] {
    return loadDevices().filter((d) => d.active);
  }
}

export const whitelistStore = new WhitelistStore();
