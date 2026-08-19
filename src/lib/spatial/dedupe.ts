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

/**
 * Inkrementeller Deduplikator (Spezifikation §2.3): prüft jeden Punkt
 * gegen eine Voxel-Hash-Struktur und nimmt ihn nur auf, wenn er neu ist.
 * O(1) pro Punkt über Zellnachbarschaft – echte Mehrfach-Scan-Abwehr.
 */
export class Deduplicator {
  private readonly cells = new Map<string, Point3[]>();
  private count = 0;

  constructor(private readonly tolerance = 0.01) {
    if (tolerance <= 0) throw new Error('tolerance muss > 0 sein');
  }

  private cellKey(x: number, y: number, z: number): string {
    return `${Math.floor(x / this.tolerance)}|${Math.floor(y / this.tolerance)}|${Math.floor(z / this.tolerance)}`;
  }

  /** true, wenn der Punkt noch nicht vorhanden ist. */
  isNewPoint(point: Point3): boolean {
    const tol2 = this.tolerance * this.tolerance;
    const cx = Math.floor(point.x / this.tolerance);
    const cy = Math.floor(point.y / this.tolerance);
    const cz = Math.floor(point.z / this.tolerance);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const cell = this.cells.get(`${cx + dx}|${cy + dy}|${cz + dz}`);
          if (!cell) continue;
          for (const p of cell) {
            const ddx = p.x - point.x;
            const ddy = p.y - point.y;
            const ddz = p.z - point.z;
            if (ddx * ddx + ddy * ddy + ddz * ddz < tol2) return false;
          }
        }
      }
    }
    return true;
  }

  /** Fügt den Punkt ein, wenn er neu ist. true = eingefügt. */
  insertIfNew(point: Point3): boolean {
    if (!this.isNewPoint(point)) return false;
    const key = this.cellKey(point.x, point.y, point.z);
    const cell = this.cells.get(key);
    if (cell) cell.push(point);
    else this.cells.set(key, [point]);
    this.count++;
    return true;
  }

  /** Verarbeitet einen Frame: liefert nur die neuen Punkte zurück. */
  processFrame(points: Point3[]): Point3[] {
    const fresh: Point3[] = [];
    for (const p of points) {
      if (this.insertIfNew(p)) fresh.push(p);
    }
    return fresh;
  }

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.cells.clear();
    this.count = 0;
  }
}
