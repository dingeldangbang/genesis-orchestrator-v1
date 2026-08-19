/**
 * 88P3dKart – Signalverarbeitung & Rauschunterdrückung (reale Algorithmen).
 *
 * - Kalman-Filter (2D-Zustand [rssi, rate]) mit adaptiver Messrausch-Anpassung
 * - Median-Filter (Ausreißer) + gleitender Mittelwert (LoRa-Kette)
 * - Hampel-Filter (MAD-basierte Ausreißererkennung/-korrektur)
 */

// ─── Kalman-Filter für RSSI ───────────────────────────────────

export interface KalmanOptions {
  /** Prozessrauschen (Standard: 0.125) */
  q?: number;
  /** Initiales Messrauschen R; wird adaptiv angepasst */
  r?: number;
  /** Zeitkonstante für die adaptive R-Anpassung */
  adaptiveWindow?: number;
}

export class KalmanFilter {
  private x0: number; // rssi
  private x1: number; // rate (dBm/s)
  private p00 = 1;
  private p01 = 0;
  private p11 = 1;
  private readonly q: number;
  private r: number;
  private readonly adaptiveWindow: number;
  private readonly recent: number[] = [];
  private initialized = false;

  constructor(options: KalmanOptions = {}) {
    this.q = options.q ?? 0.125;
    this.r = options.r ?? 8;
    this.adaptiveWindow = options.adaptiveWindow ?? 10;
    this.x0 = 0;
    this.x1 = 0;
  }

  get state(): { rssi: number; rate: number; r: number } {
    return { rssi: this.x0, rate: this.x1, r: this.r };
  }

  predict(dt: number): void {
    // x̂⁻ = F · x̂
    this.x0 = this.x0 + dt * this.x1;
    // P⁻ = F · P · Fᵀ + Q
    const p00 = this.p00 + 2 * dt * this.p01 + dt * dt * this.p11 + this.q;
    const p01 = this.p01 + dt * this.p11;
    const p11 = this.p11 + this.q;
    this.p00 = p00;
    this.p01 = p01;
    this.p11 = p11;
  }

  update(measurement: number, dt = 1): number {
    if (!this.initialized) {
      this.x0 = measurement;
      this.x1 = 0;
      this.initialized = true;
    } else {
      this.predict(dt);
    }

    // Adaptive R-Anpassung aus der Varianz der letzten Messungen
    this.recent.push(measurement);
    if (this.recent.length > this.adaptiveWindow) this.recent.shift();
    if (this.recent.length >= 3) {
      const mean = this.recent.reduce((a, b) => a + b, 0) / this.recent.length;
      const variance =
        this.recent.reduce((a, b) => a + (b - mean) * (b - mean), 0) / this.recent.length;
      this.r = Math.max(0.5, variance * 2);
    }

    // Kalman-Gain: K = P·Hᵀ / (H·P·Hᵀ + R), H = [1, 0]
    const s = this.p00 + this.r;
    const k0 = this.p00 / s;
    const k1 = this.p01 / s;

    // Update: x = x + K · (z − H·x)
    const innovation = measurement - this.x0;
    this.x0 += k0 * innovation;
    this.x1 += k1 * innovation;

    // Kovarianz-Update: P = (I − K·H) · P
    this.p00 = (1 - k0) * this.p00;
    this.p01 = (1 - k0) * this.p01;
    this.p11 = this.p11 - k1 * this.p01;
    if (this.p11 < 0) this.p11 = 0;

    return this.x0;
  }
}

// ─── Median-Filter ────────────────────────────────────────────

export class MedianFilter {
  private readonly window: number[] = [];
  constructor(private readonly size = 5) {}

  push(value: number): number {
    this.window.push(value);
    if (this.window.length > this.size) this.window.shift();
    const sorted = [...this.window].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }
}

// ─── Gleitender Mittelwert ────────────────────────────────────

export class MovingAverageFilter {
  private readonly window: number[] = [];
  constructor(private readonly size = 10) {}

  push(value: number): number {
    this.window.push(value);
    if (this.window.length > this.size) this.window.shift();
    return this.window.reduce((a, b) => a + b, 0) / this.window.length;
  }
}

// ─── LoRa-Kette: Median → gleitender Mittelwert ──────────────

export class LoRaSignalProcessor {
  private readonly median = new MedianFilter(5);
  private readonly average = new MovingAverageFilter(10);

  processRSSI(rawRSSI: number): number {
    return this.average.push(this.median.push(rawRSSI));
  }
}

// ─── Hampel-Filter (Ausreißererkennung) ──────────────────────

export interface HampelResult {
  corrected: number[];
  outlierIndices: number[];
}

/**
 * Hampel-Filter: ersetzt Ausreißer (|x_i − median| > 3·MAD·1.4826⁻¹-skaliert)
 * durch den Median des Fensters. Reale Implementierung gemäß Spezifikation.
 */
export function hampelFilter(values: number[], k = 3, threshold = 3): HampelResult {
  const corrected = [...values];
  const outlierIndices: number[] = [];
  const n = values.length;

  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - k);
    const hi = Math.min(n - 1, i + k);
    const window = values.slice(lo, hi + 1);
    const sorted = [...window].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const deviations = window.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
    const mad = deviations[Math.floor(deviations.length / 2)];
    const scale = 1.4826 * mad; // Konsistenter Schätzer für σ
    if (scale > 0 && Math.abs(values[i] - median) > threshold * scale) {
      corrected[i] = median;
      outlierIndices.push(i);
    }
  }

  return { corrected, outlierIndices };
}
