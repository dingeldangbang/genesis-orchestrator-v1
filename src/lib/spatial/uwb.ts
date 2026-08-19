/**
 * 88P3dKart – UWB TDoA/AoA & Wi-Fi RTT (reale Berechnungen).
 *
 * Die Algorithmen rechnen mit echten Laufzeit-/Winkelmessungen; die
 * Messwerte kommen von der UWB-/WiFi-RTT-Hardware (Geplant-Abschnitt:
 * native Anbindung). Ohne Eingaben gibt es keine erfundenen Ergebnisse.
 *
 *   RTT:      d = (RTT · c) / 2
 *   TDoA:     hyperbolische Ortung, linearisiertes Least-Squares
 *   AoA:      Schnittpunkt zweier Richtungsstrahlen (Triangulation)
 *   Fallback: Tabelle aus der Spezifikation (§5.3)
 */

import { Point2D } from './positioning';

const C = 299792458; // Lichtgeschwindigkeit (m/s)

export interface UwbAnchor extends Point2D {
  id: string;
}

// ─── Wi-Fi RTT (IEEE 802.11mc FTM) ───────────────────────────

/** Distanz aus Round-Trip-Time; Eingabe in Nanosekunden. */
export function rttToDistanceMeters(rttNs: number): number {
  if (!Number.isFinite(rttNs) || rttNs < 0) {
    throw new Error('RTT muss eine nicht-negative Zahl sein (ns)');
  }
  return ((rttNs / 1e9) * C) / 2;
}

// ─── UWB TDoA (hyperbolische Ortung) ─────────────────────────

export interface TdoaMeasurement {
  anchorId: string;
  /** Laufzeitdifferenz relativ zum Referenzanker (Sekunden) */
  tdoaSeconds: number;
}

/**
 * TDoA-Ortung: Δd_i = c·Δt_i definiert Hyperbeln um Ankerpaare.
 *
 * Nicht-lineares Least-Squares (Gauss-Newton) über die Residuen
 *   f_i(x) = |x − p_i| − |x − p_ref| − Δd_i
 * mit der Jacobi-Zeile
 *   ∂f_i/∂x = (x − p_i)/|x − p_i| − (x − p_ref)/|x − p_ref|
 * Startpunkt: Anker-Schwerpunkt; Abbruch bei Konvergenz oder nach
 * max. Iterationen. Benötigt mindestens 3 Anker; sonst null
 * (Fallback-Regel: AoA-only).
 */
export function tdoaLocate(
  anchors: UwbAnchor[],
  measurements: TdoaMeasurement[],
  options: { maxIterations?: number; tolerance?: number } = {},
): Point2D | null {
  if (anchors.length < 3) return null;
  const byId = new Map(anchors.map((a) => [a.id, a]));
  const valid = measurements.filter((m) => byId.has(m.anchorId) && Number.isFinite(m.tdoaSeconds));
  if (valid.length < 2) return null;

  const refId = valid[0].anchorId;
  const ref = byId.get(refId)!;
  const obs: Array<{ p: UwbAnchor; dDiff: number }> = valid
    .filter((m) => m.anchorId !== refId)
    .map((m) => ({ p: byId.get(m.anchorId)!, dDiff: m.tdoaSeconds * C - valid[0].tdoaSeconds * C }));
  if (obs.length < 2) return null;

  // Startpunkt: Schwerpunkt der Anker
  let x = anchors.reduce((s, a) => s + a.x, 0) / anchors.length;
  let y = anchors.reduce((s, a) => s + a.y, 0) / anchors.length;

  const maxIterations = options.maxIterations ?? 25;
  const tolerance = options.tolerance ?? 1e-6;

  for (let it = 0; it < maxIterations; it++) {
    const rRef = Math.hypot(x - ref.x, y - ref.y);
    if (rRef < 1e-9) {
      // Startpunkt exakt auf der Referenz → leicht verschieben
      x += 1e-3;
      continue;
    }

    // Normalengleichungen JᵀJ·δ = −Jᵀf
    let jtj00 = 0;
    let jtj01 = 0;
    let jtj11 = 0;
    let jtf0 = 0;
    let jtf1 = 0;

    for (const { p, dDiff } of obs) {
      const ri = Math.hypot(x - p.x, y - p.y);
      if (ri < 1e-9) continue;
      const f = ri - rRef - dDiff;
      const jx = (x - p.x) / ri - (x - ref.x) / rRef;
      const jy = (y - p.y) / ri - (y - ref.y) / rRef;
      jtj00 += jx * jx;
      jtj01 += jx * jy;
      jtj11 += jy * jy;
      jtf0 += jx * f;
      jtf1 += jy * f;
    }

    const det = jtj00 * jtj11 - jtj01 * jtj01;
    if (Math.abs(det) < 1e-12) return null; // degenerativ (Anker kollinear)

    const dx = -(jtj11 * jtf0 - jtj01 * jtf1) / det;
    const dy = -(jtj00 * jtf1 - jtj01 * jtf0) / det;
    x += dx;
    y += dy;

    if (Math.hypot(dx, dy) < tolerance) {
      return { x, y };
    }
  }

  // Nicht konvergiert → kein Ergebnis (keine erfundene Position)
  return null;
}

// ─── AoA (Angle of Arrival) ──────────────────────────────────

export interface AoaMeasurement {
  anchorId: string;
  /** Einfallswinkel in Radiant (0 = +x-Achse) */
  angleRad: number;
}

/**
 * AoA-Triangulation: Schnittpunkt der Richtungsstrahlen zweier Anker.
 * Bei parallelen Strahlen (sin ≈ 0) null.
 */
export function aoaLocate(anchors: UwbAnchor[], measurements: AoaMeasurement[]): Point2D | null {
  if (measurements.length < 2) return null;
  const byId = new Map(anchors.map((a) => [a.id, a]));
  const m1 = measurements[0];
  const m2 = measurements.find((m) => m.anchorId !== m1.anchorId);
  if (!m2) return null;
  const p1 = byId.get(m1.anchorId);
  const p2 = byId.get(m2.anchorId);
  if (!p1 || !p2) return null;

  const d1 = { x: Math.cos(m1.angleRad), y: Math.sin(m1.angleRad) };
  const d2 = { x: Math.cos(m2.angleRad), y: Math.sin(m2.angleRad) };
  const denom = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(denom) < 1e-9) return null; // parallele Strahlen
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const t = (dx * d2.y - dy * d2.x) / denom;
  return { x: p1.x + t * d1.x, y: p1.y + t * d1.y };
}

// ─── Fallback-Strategie (Spezifikation §5.3) ─────────────────

export interface FallbackContext {
  uwbAnchorsVisible: number;
  wifiRttSupported: boolean;
  gpsAvailable: boolean;
  nonlinearEnvironment: boolean;
}

export interface FallbackDecision {
  primary: string;
  fallback: string | null;
  reason: string;
}

export function selectFallback(ctx: FallbackContext): FallbackDecision {
  if (ctx.uwbAnchorsVisible >= 4) {
    return { primary: 'uwb_tdoa', fallback: null, reason: '≥ 4 UWB-Anker sichtbar' };
  }
  if (ctx.uwbAnchorsVisible >= 2) {
    return { primary: 'uwb_aoa', fallback: 'uwb_tdoa', reason: '< 4 Anker → AoA-only' };
  }
  if (ctx.wifiRttSupported) {
    return { primary: 'wifi_rtt', fallback: 'rssi_trilateration', reason: 'FTM verfügbar' };
  }
  if (ctx.gpsAvailable) {
    return { primary: 'gps', fallback: 'wifi_fingerprinting', reason: 'GPS verfügbar' };
  }
  if (ctx.nonlinearEnvironment) {
    return { primary: 'particle_filter', fallback: 'ekf', reason: 'Nicht-lineare Umgebung → Partikel-Filter statt EKF' };
  }
  return { primary: 'rssi_trilateration', fallback: 'weighted_centroid', reason: 'Basis-Fallback über RSSI' };
}
