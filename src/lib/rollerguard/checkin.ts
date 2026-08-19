/**
 * RollerGuard Pro – NTAG/NFC Check-In/Check-Out.
 *
 * NTAG-Tokens sind passiv (0–4 cm): Ortung ist hier logisch über
 * Check-In/Check-Out-Stationen. Die Logik ist ECHT: WebNFC wird
 * verwendet, wenn verfügbar; sonst werden manuelle Operator-Scans
 * aufgezeichnet. Es werden keine Scans erfunden.
 */

const STORE_KEY = 'rollerguard.checkins';
const MAX_ENTRIES = 300;

export interface CheckInEntry {
  time: string;
  tagId: string;
  station: string;
  type: 'in' | 'out';
  method: 'nfc' | 'manual';
}

function loadEntries(): CheckInEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(STORE_KEY);
    return raw === null ? [] : (JSON.parse(raw) as CheckInEntry[]);
  } catch {
    return [];
  }
}

function saveEntries(entries: CheckInEntry[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORE_KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)));
  } catch {
    /* ignorieren */
  }
}

export function webNfcAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).NDEFReader);
}

/**
 * Liest ein NFC-Tag (WebNFC) und liefert dessen Serial/UID.
 * Ehrliche Meldung, wenn WebNFC nicht verfügbar ist.
 */
export async function readNfcTag(timeoutMs = 8000): Promise<{ ok: boolean; tagId?: string; error?: string }> {
  const win: any = typeof window !== 'undefined' ? window : {};
  if (!win.NDEFReader) {
    return { ok: false, error: 'WebNFC nicht verfügbar – manuellen Check-In verwenden' };
  }
  try {
    const reader = new win.NDEFReader();
    await reader.scan();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve({ ok: false, error: 'Kein NFC-Tag erkannt (Timeout)' });
      }, timeoutMs);
      reader.onreading = (event: any) => {
        clearTimeout(timer);
        resolve({ ok: true, tagId: event.serialNumber || 'unbekanntes Tag' });
      };
      reader.onerror = () => {
        clearTimeout(timer);
        resolve({ ok: false, error: 'NFC-Lesefehler' });
      };
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Check-In/Check-Out-Log: trägt ein Ereignis ein (manuell oder per NFC).
 * Der letzte Zustand je Tag bestimmt, ob es „eingecheckt" ist.
 */
export class CheckInLog {
  checkIn(tagId: string, station: string, method: 'nfc' | 'manual'): CheckInEntry {
    return this._add(tagId, station, 'in', method);
  }

  checkOut(tagId: string, station: string, method: 'nfc' | 'manual'): CheckInEntry {
    return this._add(tagId, station, 'out', method);
  }

  private _add(tagId: string, station: string, type: 'in' | 'out', method: 'nfc' | 'manual'): CheckInEntry {
    const entry: CheckInEntry = { time: new Date().toISOString(), tagId, station, type, method };
    const entries = loadEntries();
    entries.push(entry);
    saveEntries(entries);
    return entry;
  }

  entries(limit = 50): CheckInEntry[] {
    return loadEntries().slice(-limit).reverse();
  }

  /** Letzter Zustand je Tag (eingecheckt/ausgecheckt). */
  statusPerTag(): Array<{ tagId: string; state: 'in' | 'out'; station: string; time: string }> {
    const map = new Map<string, CheckInEntry>();
    for (const e of loadEntries()) {
      map.set(e.tagId, e); // letzter Eintrag gewinnt
    }
    return Array.from(map.entries()).map(([tagId, e]) => ({
      tagId,
      state: e.type,
      station: e.station,
      time: e.time,
    }));
  }

  clear(): void {
    saveEntries([]);
  }
}

export const checkInLog = new CheckInLog();
