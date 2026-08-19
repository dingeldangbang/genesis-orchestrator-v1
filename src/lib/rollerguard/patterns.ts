/**
 * RollerGuard Pro – Rekursives Lernen Level 2: Zeitmuster.
 *
 * Protokolliert reale Sichtungen pro Gerät und berechnet echte
 * Zeitfenster-Statistiken (Wann wurde das Gerät bisher gefunden?).
 * Ohne Daten wird ehrlich „zu wenig Daten" gemeldet — keine erfundenen
 * Vorhersagen.
 */

const STORE_KEY = 'rollerguard.sightings';
const MAX_PER_DEVICE = 200;

export interface Sighting {
  time: string; // ISO
  found: boolean;
  source: string;
}

export interface TemporalPattern {
  deviceId: string;
  totalSightings: number;
  foundCount: number;
  foundRate: number;
  /** 24 Stunden-Buckets mit Fundraten (0..1) */
  hourBuckets: number[];
  /** Bestes Stundenfenster (0-23) oder null bei zu wenig Daten */
  bestHour: number | null;
  confidence: 'niedrig' | 'mittel' | 'hoch';
}

function loadAll(): Record<string, Sighting[]> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(STORE_KEY);
    return raw === null ? {} : (JSON.parse(raw) as Record<string, Sighting[]>);
  } catch {
    return {};
  }
}

function saveAll(data: Record<string, Sighting[]>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORE_KEY, JSON.stringify(data));
  } catch {
    /* ignorieren */
  }
}

export class PatternLearner {
  /** Zeichnet eine echte Sichtung auf. */
  record(deviceId: string, found: boolean, source: string): void {
    const all = loadAll();
    const list = all[deviceId] ?? [];
    list.push({ time: new Date().toISOString(), found, source });
    all[deviceId] = list.slice(-MAX_PER_DEVICE);
    saveAll(all);
  }

  /** Roh-Historie eines Geräts. */
  history(deviceId: string): Sighting[] {
    return loadAll()[deviceId] ?? [];
  }

  /**
   * Analysiert das Zeitmuster eines Geräts (echte Statistik über die
   * aufgezeichneten Sichtungen). Unter 5 Sichtungen: zu wenig Daten.
   */
  analyze(deviceId: string): TemporalPattern {
    const list = this.history(deviceId);
    const totalSightings = list.length;
    const foundList = list.filter((s) => s.found);
    const foundCount = foundList.length;
    const foundRate = totalSightings > 0 ? foundCount / totalSightings : 0;

    const hourBuckets = new Array(24).fill(0);
    const hourTotal = new Array(24).fill(0);
    for (const s of list) {
      const hour = new Date(s.time).getHours();
      hourTotal[hour]++;
      if (s.found) hourBuckets[hour]++;
    }
    const rates = hourBuckets.map((f, i) => (hourTotal[i] > 0 ? f / hourTotal[i] : 0));

    let bestHour: number | null = null;
    if (totalSightings >= 5) {
      let best = -1;
      for (let h = 0; h < 24; h++) {
        if (hourTotal[h] > 0 && rates[h] > (best >= 0 ? rates[best] : -1)) {
          best = h;
        }
      }
      bestHour = best >= 0 ? best : null;
    }

    const confidence: TemporalPattern['confidence'] =
      totalSightings >= 20 ? 'hoch' : totalSightings >= 5 ? 'mittel' : 'niedrig';

    return {
      deviceId,
      totalSightings,
      foundCount,
      foundRate: Number(foundRate.toFixed(3)),
      hourBuckets: rates.map((r) => Number(r.toFixed(3))),
      bestHour,
      confidence,
    };
  }

  /** Alle Geräte mit Daten. */
  devices(): string[] {
    return Object.keys(loadAll());
  }

  clear(deviceId?: string): void {
    if (deviceId) {
      const all = loadAll();
      delete all[deviceId];
      saveAll(all);
    } else {
      saveAll({});
    }
  }
}

export const patternLearner = new PatternLearner();
