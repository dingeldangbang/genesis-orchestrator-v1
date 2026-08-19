/**
 * 88P3dKart – räumliche Gruppierung (DBSCAN, real).
 *
 * Die Live-View-Pipeline gruppiert Punkte nach räumlicher Nähe zu
 * Objekt-Clustern (Spezifikation: Prozesskette Schritt 2). DBSCAN ist
 * deterministisch und erfindet keine Cluster; Rauschen wird als solches
 * gekennzeichnet.
 */

import { Point3 } from './dedupe';

export interface ClusterResult {
  /** Punkt-Indizes je Cluster */
  clusters: number[][];
  /** Indizes, die keinem Cluster zugeordnet wurden (Rauschen) */
  noise: number[];
}

function dist2(a: Point3, b: Point3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

export function dbscan(points: Point3[], eps = 0.15, minPts = 4): ClusterResult {
  const n = points.length;
  const eps2 = eps * eps;
  const labels = new Int32Array(n).fill(-2); // -2 = unbesucht, -1 = Rauschen, >=0 = Cluster
  const clusters: number[][] = [];

  const neighborsOf = (i: number): number[] => {
    const out: number[] = [];
    for (let j = 0; j < n; j++) {
      if (dist2(points[i], points[j]) <= eps2) out.push(j);
    }
    return out;
  };

  let clusterId = 0;
  for (let i = 0; i < n; i++) {
    if (labels[i] !== -2) continue;
    const neighbors = neighborsOf(i);
    if (neighbors.length < minPts) {
      labels[i] = -1; // vorläufig Rauschen
      continue;
    }
    labels[i] = clusterId;
    const members = [i];
    const seed = [...neighbors];
    for (let s = 0; s < seed.length; s++) {
      const j = seed[s];
      if (labels[j] === -1) {
        labels[j] = clusterId; // Rauschen wird Randpunkt
        members.push(j);
        continue;
      }
      if (labels[j] !== -2) continue;
      labels[j] = clusterId;
      members.push(j);
      const jNeighbors = neighborsOf(j);
      if (jNeighbors.length >= minPts) {
        for (const k of jNeighbors) {
          if (!seed.includes(k)) seed.push(k);
        }
      }
    }
    clusters.push(members);
    clusterId++;
  }

  const noise: number[] = [];
  for (let i = 0; i < n; i++) {
    if (labels[i] === -1) noise.push(i);
  }
  return { clusters, noise };
}

/** Merkmalsextraktion pro Cluster (Geometrie + Dynamik, echte Berechnung). */
export function clusterFeatures(points: Point3[], indices: number[]): {
  centroid: Point3;
  height: number;
  width: number;
  volume: number;
  size: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const i of indices) {
    const p = points[i];
    cx += p.x;
    cy += p.y;
    cz += p.z;
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    minZ = Math.min(minZ, p.z);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
    maxZ = Math.max(maxZ, p.z);
  }
  const count = Math.max(1, indices.length);
  const width = maxX - minX;
  const depth = maxY - minY;
  const height = maxZ - minZ;
  return {
    centroid: { x: cx / count, y: cy / count, z: cz / count },
    height,
    width,
    volume: width * depth * height,
    size: indices.length,
  };
}
