/**
 * 88P3dKart – Pfadverlust-Modell & Distanzberechnung (real).
 *
 * Log-Distance Path Loss Model:
 *   PL(d) = PL(d₀) + 10·n·log₁₀(d/d₀) + X_σ
 *   d = d₀ · 10^((PL(d₀) − RSSI) / (10·n))
 *
 * Kalibrierungs-Standardwerte aus ESP32-Messreihe (50 Messungen bei
 * 1/2/3/4 m): A = −61.92 dBm @ 1 m, n = 1.64. Die Kalibrierung kann
 * zur Laufzeit mit echten Messpunkten neu berechnet werden.
 */

export interface PathLossCalibration {
  /** RSSI bei Referenzdistanz d₀ (dBm) */
  a: number;
  /** Pfadverlust-Exponent n */
  n: number;
  /** Referenzdistanz d₀ (Meter) */
  d0: number;
}

export const DEFAULT_CALIBRATION: PathLossCalibration = {
  a: -61.92,
  n: 1.64,
  d0: 1,
};

export function rssiToDistance(rssi: number, cal: PathLossCalibration = DEFAULT_CALIBRATION): number {
  const exponent = (cal.a - rssi) / (10 * cal.n);
  return cal.d0 * Math.pow(10, exponent);
}

export function distanceToRssi(distance: number, cal: PathLossCalibration = DEFAULT_CALIBRATION): number {
  if (distance <= 0) return cal.a;
  return cal.a - 10 * cal.n * Math.log10(distance / cal.d0);
}

export interface CalibrationPoint {
  distance: number;
  rssi: number;
}

/**
 * Lineare Regression über (log₁₀(d/d₀), RSSI) zur echten Kalibrierung
 * aus Messpunkten. Liefert A (RSSI bei d₀) und n.
 */
export function calibratePathLoss(
  points: CalibrationPoint[],
  d0 = 1,
): PathLossCalibration {
  const usable = points.filter((p) => p.distance > 0 && Number.isFinite(p.rssi));
  if (usable.length < 2) {
    throw new Error('Kalibrierung benötigt mindestens 2 reale Messpunkte');
  }
  const xs = usable.map((p) => Math.log10(p.distance / d0));
  const ys = usable.map((p) => p.rssi);
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) * (xs[i] - meanX);
  }
  if (den === 0) {
    throw new Error('Kalibrierung: Messpunkte müssen unterschiedliche Distanzen haben');
  }
  const slope = num / den; // = −10·n
  const n = -slope / 10;
  const a = meanY + 10 * n * meanX; // RSSI bei d₀
  return { a, n, d0 };
}
