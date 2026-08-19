/**
 * 88P3dKart – Deduplizierung bereits bekannter Mesh-/Scan-Punkte (real).
 *
 * Mechanismen der Spezifikation (Abschnitt A):
 *  1. Voxel-basierte Deduplizierung (Gitter, Mittelwert pro Zelle)
 *  2. Distanz-basierte Deduplizierung (Schwellwert)
 *  3. Erkennung von Mehrfach-Scans desselben Gebäudes (Fingerprint)
 *  4. Differenz-Analyse: nur neue/veränderte Bereiche übernehmen
 */

import { sha256Sync } from './sha256';

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** Voxel-Grid-Downsampling: ein Punkt (Zentroid) pro Zelle. */
export function voxelGridDownsample(points: Point3[], cellSize = 0.01): Point3[] {
  if (cellSize <= 0) throw new Error('cellSize muss > 0 sein');
  const cells = new Map<string, { sx: number; sy: number; sz: number; n: number }>();
  for (const p of points) {
    const key = `${Math.floor(p.x / cellSize)}|${Math.floor(p.y / cellSize)}|${Math.floor(p.z / cellSize)}`;
    const c = cells.get(key);
    if (c) {
      c.sx += p.x;
      c.sy += p.y;
      c.sz += p.z;
      c.n++;
    } else {
      cells.set(key, { sx: p.x, sy: p.y, sz: p.z, n: 1 });
    }
  }
  return Array.from(cells.values()).map((c) => ({ x: c.sx / c.n, y: c.sy / c.n, z: c.sz / c.n }));
}

/**
 * Distanz-basierte Deduplizierung gegen eine bestehende Punktwolke:
 * liefert nur Punkte, die weiter als minDistance von allen bestehenden
 * Punkten entfernt sind.
 */
export function distanceDedupe(existing: Point3[], incoming: Point3[], minDistance = 0.01): Point3[] {
  const kept: Point3[] = [];
  const minD2 = minDistance * minDistance;
  for (const p of incoming) {
    let duplicate = false;
    for (const e of existing) {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const dz = e.z - p.z;
      if (dx * dx + dy * dy + dz * dz < minD2) {
        duplicate = true;
        break;
      }
    }
    if (!duplicate) {
      for (const k of kept) {
        const dx = k.x - p.x;
        const dy = k.y - p.y;
        const dz = k.z - p.z;
        if (dx * dx + dy * dy + dz * dz < minD2) {
          duplicate = true;
          break;
        }
      }
    }
    if (!duplicate) kept.push(p);
  }
  return kept;
}

export interface Bounds {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export function boundsOf(points: Point3[]): Bounds | null {
  if (points.length === 0) return null;
  const b: Bounds = {
    minX: Infinity,
    minY: Infinity,
    minZ: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
    maxZ: -Infinity,
  };
  for (const p of points) {
    b.minX = Math.min(b.minX, p.x);
    b.minY = Math.min(b.minY, p.y);
    b.minZ = Math.min(b.minZ, p.z);
    b.maxX = Math.max(b.maxX, p.x);
    b.maxY = Math.max(b.maxY, p.y);
    b.maxZ = Math.max(b.maxZ, p.z);
  }
  return b;
}

/** Gebäude-Fingerprint zur Erkennung von Mehrfach-Scans (Bounds + Anzahl). */
export function buildingFingerprint(points: Point3[]): string {
  const b = boundsOf(points);
  if (!b) return 'leer';
  const rounded = [b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ]
    .map((v) => v.toFixed(2))
    .join('|');
  return sha256Sync(new TextEncoder().encode(`${rounded}#${points.length}`)).slice(0, 16);
}

export interface VoxelDiff {
  added: Point3[];
  unchangedCount: number;
}

/**
 * Differenz-Analyse für wiederholte Scans: übernimmt nur Punkte, die in
 * der bestehenden Karte noch nicht vorhanden sind (identische Bereiche
 * werden übersprungen).
 */
export function diffScan(existing: Point3[], incoming: Point3[], tolerance = 0.02): VoxelDiff {
  const added = distanceDedupe(existing, incoming, tolerance);
  return { added, unchangedCount: incoming.length - added.length };
}
