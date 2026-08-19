/**
 * 88P3dKart – Positionsalgorithmen (reale Mathematik, keine Simulation).
 *
 * - Geschlossene Trilateration (3+ Anker)
 * - Weighted Centroid Localization (< 3 Anker / hohes Rauschen)
 * - k-NN- & Weighted-k-NN-Fingerprinting mit realer Fingerabdruck-Datenbank
 */

export interface Point2D {
  x: number;
  y: number;
}

export interface Anchor extends Point2D {
  /** Gemessene/geschätzte Distanz zum Anker (Meter) */
  distance: number;
}

// ─── Trilateration (Closed-Form) ─────────────────────────────

/**
 * Geschlossene 2D-Trilateration:
 *   e_x = (P2−P1)/|P2−P1|,  i = e_x·(P3−P1),  e_y = normiert(P3−P1−i·e_x)
 *   d = |P2−P1|,  j = e_y·(P3−P1)
 *   x = (r1²−r2²+d²)/(2d)
 *   y = (r1²−r3²+i²+j²−2ix)/(2j)
 *   Ergebnis = P1 + x·e_x + y·e_y
 * Gibt null zurück bei degenerativer Anker-Anordnung.
 */
export function trilaterate(anchors: Anchor[]): Point2D | null {
  if (anchors.length < 3) return null;
  const [p1, p2, p3] = anchors;
  const r1 = p1.distance;
  const r2 = p2.distance;
  const r3 = p3.distance;

  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const d = Math.hypot(dx, dy);
  if (d === 0) return null;

  const ex = { x: dx / d, y: dy / d };
  const p3x = p3.x - p1.x;
  const p3y = p3.y - p1.y;
  const i = ex.x * p3x + ex.y * p3y;
  const eyRaw = { x: p3x - i * ex.x, y: p3y - i * ex.y };
  const j = Math.hypot(eyRaw.x, eyRaw.y);
  if (j === 0) return null; // Anker kollinear
  const ey = { x: eyRaw.x / j, y: eyRaw.y / j };

  const x = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const y = (r1 * r1 - r3 * r3 + i * i + j * j - 2 * i * x) / (2 * j);

  return { x: p1.x + x * ex.x + y * ey.x, y: p1.y + x * ex.y + y * ey.y };
}

// ─── Weighted Centroid Localization ──────────────────────────

/** Position = Σ(w_i·P_i)/Σw_i mit w_i = 1/(d_i + ε). */
export function weightedCentroid(anchors: Anchor[], epsilon = 0.1): Point2D | null {
  if (anchors.length === 0) return null;
  let wx = 0;
  let wy = 0;
  let wSum = 0;
  for (const a of anchors) {
    const w = 1 / (Math.max(0, a.distance) + epsilon);
    wx += w * a.x;
    wy += w * a.y;
    wSum += w;
  }
  if (wSum === 0) return null;
  return { x: wx / wSum, y: wy / wSum };
}

/** Wählt automatisch das passende Verfahren (Fallback-Strategie der Spezifikation). */
export function localize(anchors: Anchor[]): { point: Point2D | null; method: string } {
  if (anchors.length >= 3) {
    const t = trilaterate(anchors);
    if (t) return { point: t, method: 'trilateration' };
  }
  return {
    point: weightedCentroid(anchors),
    method: anchors.length > 0 ? 'weighted_centroid' : 'none',
  };
}

// ─── Fingerprinting (k-NN / Weighted k-NN) ───────────────────

export interface Fingerprint {
  position: Point2D;
  /** Gerät-/Beacon-Kennung → RSSI */
  rssiMap: Record<string, number>;
  recordedAt: string;
}

export function euclideanRssiDistance(
  a: Record<string, number>,
  b: Record<string, number>,
): number {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let sum = 0;
  let count = 0;
  keys.forEach((k) => {
    if (k in a && k in b) {
      sum += (a[k] - b[k]) * (a[k] - b[k]);
    } else {
      // Fehlende Sichtbarkeit wird mit Strafdistanz (10 dB) bewertet
      sum += 100;
    }
    count++;
  });
  return count > 0 ? Math.sqrt(sum / count) : Number.POSITIVE_INFINITY;
}

export function knnLocate(
  fingerprints: Fingerprint[],
  observed: Record<string, number>,
  k = 3,
  weighted = true,
): Point2D | null {
  if (fingerprints.length === 0) return null;
  const ranked = fingerprints
    .map((fp) => ({ fp, dist: euclideanRssiDistance(fp.rssiMap, observed) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, Math.min(k, fingerprints.length));

  if (!weighted) {
    const x = ranked.reduce((s, r) => s + r.fp.position.x, 0) / ranked.length;
    const y = ranked.reduce((s, r) => s + r.fp.position.y, 0) / ranked.length;
    return { x, y };
  }

  let wSum = 0;
  let wx = 0;
  let wy = 0;
  for (const r of ranked) {
    const w = 1 / (r.dist + 0.1);
    wSum += w;
    wx += w * r.fp.position.x;
    wy += w * r.fp.position.y;
  }
  return wSum > 0 ? { x: wx / wSum, y: wy / wSum } : null;
}
