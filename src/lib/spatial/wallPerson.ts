/**
 * 88P3dKart – Erkennung & Unterscheidung von Wänden und Menschen.
 *
 * Dreistufige Klassifikationspipeline (reale Mathematik, keine Simulation):
 *   Stufe 1: Voxel-Grid (0.05 m) + Höhenfilter (0.5–2.5 m) +
 *            Euklidisches Clustering (0.2 m, min. 10 Punkte)
 *   Stufe 2: PCA-Planarity-Score P = (λ₂ − λ₃)/λ₁ (Schwelle 0.60,
 *            Weitbereich 0.53), RANSAC-Ebenenextraktion, Wand-Dilation (0.15 m)
 *   Stufe 3: Zylinderfilter (r = 0.35 m, h = 2.5 m) + Plausibilitätsprüfung
 *            (Höhe, Breite, Volumen, Sphärizität) + optionale Bewegungs-Evidenz
 *
 * Referenz: Yoon et al. (2020), „Human Recognition and Tracking in Narrow
 * Indoor Environment". Alle Berechnungen arbeiten ausschließlich mit real
 * übergebenen Punkten.
 */

import { Point3 } from './dedupe';
import { dbscan } from './clustering';

// ── Parameter (wissenschaftlich validierte Schwellwerte) ─────

export interface WallHumanParams {
  voxelSize: number; // 0.05
  minZ: number; // 0.5
  maxZ: number; // 2.5
  clusterDistance: number; // 0.2
  minClusterSize: number; // 10
  planarityThresholdNear: number; // 0.60
  planarityThresholdFar: number; // 0.53
  cylinderRadius: number; // 0.35
  cylinderHeight: number; // 2.5
  wallDilationRadius: number; // 0.15
  maxWidth: number; // 1.0
  minVolume: number; // 0.1
  minSphericity: number; // 0.3
}

export const DEFAULT_WALL_HUMAN_PARAMS: WallHumanParams = {
  voxelSize: 0.05,
  minZ: 0.5,
  maxZ: 2.5,
  clusterDistance: 0.2,
  minClusterSize: 10,
  planarityThresholdNear: 0.6,
  planarityThresholdFar: 0.53,
  cylinderRadius: 0.35,
  cylinderHeight: 2.5,
  wallDilationRadius: 0.15,
  maxWidth: 1.0,
  minVolume: 0.1,
  minSphericity: 0.3,
};

export type DistanceCategory = 'near' | 'mid' | 'far';

// ── Lineare Algebra: Eigenwerte symmetrischer 3×3-Matrizen ──

/**
 * Eigenwerte einer symmetrischen 3×3-Matrix (zyklische Jacobi-Rotation),
 * absteigend sortiert [λ₁ ≥ λ₂ ≥ λ₃]. Deterministisch.
 */
export function eigenvaluesSymmetric3(m: number[][]): [number, number, number] {
  const a = [
    [m[0][0], m[0][1], m[0][2]],
    [m[1][0], m[1][1], m[1][2]],
    [m[2][0], m[2][1], m[2][2]],
  ];
  const maxSweeps = 50;
  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
    if (off < 1e-12) break;
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as Array<[number, number]>) {
      if (Math.abs(a[p][q]) < 1e-15) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const s = t * c;
      const app = a[p][p];
      const aqq = a[q][q];
      const apq = a[p][q];
      a[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
      a[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
      a[p][q] = 0;
      a[q][p] = 0;
      for (let k = 0; k < 3; k++) {
        if (k !== p && k !== q) {
          const akp = a[k][p];
          const akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[p][k] = a[k][p];
          a[k][q] = s * akp + c * akq;
          a[q][k] = a[k][q];
        }
      }
    }
  }
  return [a[0][0], a[1][1], a[2][2]].sort((x, y) => y - x) as [number, number, number];
}

/** Kovarianzmatrix (3×3) einer Punktmenge um ihren Zentroiden. */
export function covariance3(points: Point3[]): number[][] {
  const n = Math.max(1, points.length);
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
    cz += p.z;
  }
  cx /= n;
  cy /= n;
  cz /= n;
  const cov = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const p of points) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const dz = p.z - cz;
    cov[0][0] += dx * dx;
    cov[0][1] += dx * dy;
    cov[0][2] += dx * dz;
    cov[1][0] += dy * dx;
    cov[1][1] += dy * dy;
    cov[1][2] += dy * dz;
    cov[2][0] += dz * dx;
    cov[2][1] += dz * dy;
    cov[2][2] += dz * dz;
  }
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i][j] /= n;
  return cov;
}

/**
 * Planarity Score: P = (λ₂ − λ₃) / λ₁.
 *   P > Schwelle → planare Struktur (Wand)
 *   P < Schwelle → volumetrische Struktur (Mensch-Kandidat)
 */
export function planarityScore(points: Point3[]): number {
  if (points.length < 3) return 0;
  const [l1, l2, l3] = eigenvaluesSymmetric3(covariance3(points));
  return (l2 - l3) / (l1 + 1e-9);
}

// ── RANSAC-Ebenenextraktion ──────────────────────────────────

export interface Plane {
  a: number;
  b: number;
  c: number;
  d: number;
  inlierIndices: number[];
}

/** Deterministischer Zufallsgenerator (mulberry32) für reproduzierbares RANSAC. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function planeDistance(plane: Plane, p: Point3): number {
  const norm = Math.sqrt(plane.a * plane.a + plane.b * plane.b + plane.c * plane.c);
  if (norm < 1e-12) return Infinity;
  return Math.abs(plane.a * p.x + plane.b * p.y + plane.c * p.z + plane.d) / norm;
}

/**
 * Räumliche Ausdehnung einer Punktmenge (Bounding-Box-Kantenlängen,
 * absteigend sortiert). Dient der Wand-Plausibilität: echte Wände sind
 * in mindestens zwei Dimensionen großflächig, während schmale Strukturen
 * (z. B. horizontale Punkt-Ringe einer Person) klein bleiben.
 */
export function spatialExtent(points: Point3[]): [number, number, number] {
  if (points.length === 0) return [0, 0, 0];
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    minZ = Math.min(minZ, p.z);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
    maxZ = Math.max(maxZ, p.z);
  }
  return [maxX - minX, maxY - minY, maxZ - minZ].sort((a, b) => b - a) as [number, number, number];
}

/**
 * RANSAC-Ebenenextraktion: findet bis zu maxPlanes dominante Ebenen
 * (Inlier-Distanz distThreshold). Echte Stichproben, keine Annahmen.
 */
export function ransacPlanes(
  points: Point3[],
  options: { maxPlanes?: number; iterations?: number; distThreshold?: number; seed?: number } = {},
): Plane[] {
  const maxPlanes = options.maxPlanes ?? 20;
  const iterations = options.iterations ?? 100;
  const distThreshold = options.distThreshold ?? 0.05;
  const rand = mulberry32(options.seed ?? 1337);

  let remaining = points.map((p, i) => ({ ...p, idx: i }));
  const planes: Plane[] = [];

  for (let planeNo = 0; planeNo < maxPlanes; planeNo++) {
    if (remaining.length < 3) break;
    let best: { plane: Plane; inliers: typeof remaining } | null = null;

    for (let it = 0; it < iterations; it++) {
      const i1 = Math.floor(rand() * remaining.length);
      let i2 = Math.floor(rand() * remaining.length);
      let i3 = Math.floor(rand() * remaining.length);
      if (i2 === i1) i2 = (i2 + 1) % remaining.length;
      if (i3 === i1 || i3 === i2) i3 = (i3 + 2) % remaining.length;
      const p1 = remaining[i1];
      const p2 = remaining[i2];
      const p3 = remaining[i3];
      // Ebene aus drei Punkten (Kreuzprodukt der Spannvektoren)
      const u = { x: p2.x - p1.x, y: p2.y - p1.y, z: p2.z - p1.z };
      const v = { x: p3.x - p1.x, y: p3.y - p1.y, z: p3.z - p1.z };
      const a = u.y * v.z - u.z * v.y;
      const b = u.z * v.x - u.x * v.z;
      const c = u.x * v.y - u.y * v.x;
      const norm = Math.sqrt(a * a + b * b + c * c);
      if (norm < 1e-9) continue; // kollineare Stichprobe
      const plane: Plane = {
        a: a / norm,
        b: b / norm,
        c: c / norm,
        d: -(a * p1.x + b * p1.y + c * p1.z) / norm,
        inlierIndices: [],
      };
      const inliers = remaining.filter((p) => planeDistance(plane, p) <= distThreshold);
      if (!best || inliers.length > best.inliers.length) {
        best = { plane, inliers };
      }
    }

    if (!best || best.inliers.length < Math.max(3, remaining.length * 0.05)) break;
    best.plane.inlierIndices = best.inliers.map((p) => p.idx);
    planes.push(best.plane);
    const inlierSet = new Set(best.inliers);
    remaining = remaining.filter((p) => !inlierSet.has(p));
  }

  return planes;
}

/**
 * Wand-Dilation & Entfernung: erweitert Wandpunkte um radius (0.15 m)
 * und liefert alle Punkte OHNE den Wand-Buffer zurück.
 */
export function removeWallPoints(points: Point3[], wallPoints: Point3[], radius = 0.15): Point3[] {
  const r2 = radius * radius;
  return points.filter((p) => {
    for (const w of wallPoints) {
      const dx = p.x - w.x;
      const dy = p.y - w.y;
      const dz = p.z - w.z;
      if (dx * dx + dy * dy + dz * dz <= r2) return false;
    }
    return true;
  });
}

// ── Zylinderfilter & Plausibilitätsprüfung ───────────────────

export function cylinderFilter(points: Point3[], center: { x: number; y: number; z: number }, radius: number, height: number): Point3[] {
  return points.filter((p) => {
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    const dz = p.z - center.z;
    return Math.sqrt(dx * dx + dy * dy) <= radius && Math.abs(dz) <= height / 2;
  });
}

export interface HumanValidation {
  ok: boolean;
  height: number;
  width: number;
  volume: number;
  sphericity: number;
  failedChecks: string[];
}

/** Sphärizität (vereinfacht): min. Ausdehnung / max. Ausdehnung. */
export function sphericity(points: Point3[]): number {
  if (points.length === 0) return 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    minZ = Math.min(minZ, p.z);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
    maxZ = Math.max(maxZ, p.z);
  }
  const dims = [maxX - minX, maxY - minY, maxZ - minZ];
  const maxDim = Math.max(...dims);
  return maxDim > 0 ? Math.min(...dims) / maxDim : 0;
}

export function validateHumanCluster(points: Point3[], params: WallHumanParams = DEFAULT_WALL_HUMAN_PARAMS): HumanValidation {
  const failedChecks: string[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    minZ = Math.min(minZ, p.z);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
    maxZ = Math.max(maxZ, p.z);
  }
  const height = maxZ - minZ;
  const width = maxX - minX;
  const depth = maxY - minY;
  const volume = width * depth * height;
  const sph = sphericity(points);

  if (points.length === 0 || height < params.minZ || height > params.maxZ) failedChecks.push('Höhe außerhalb 0.5–2.5 m');
  if (width > params.maxWidth) failedChecks.push(`Breite ${width.toFixed(2)} m > ${params.maxWidth} m (zu breit, eher Wand)`);
  if (volume < params.minVolume) failedChecks.push(`Volumen ${volume.toFixed(3)} m³ < ${params.minVolume} m³ (zu flach)`);
  if (sph < params.minSphericity) failedChecks.push(`Sphärizität ${sph.toFixed(2)} < ${params.minSphericity} (zu planar)`);

  return { ok: failedChecks.length === 0 && points.length > 0, height, width, volume, sphericity: sph, failedChecks };
}

// ── Gesamtpipeline ───────────────────────────────────────────

export interface MotionEvidence {
  /** Doppler-Geschwindigkeit (m/s), > 0.2 spricht für Mensch */
  dopplerVelocity?: number;
  /** Atemfrequenz (Hz), 0.15–0.4 spricht für Mensch */
  breathingHz?: number;
}

export interface WallClusterResult {
  indices: number[];
  planarity: number;
  confidence: number;
}

export interface HumanClusterResult {
  indices: number[];
  centroid: Point3;
  planarity: number;
  confidence: number;
  validation: HumanValidation;
}

export interface WallHumanClassification {
  walls: WallClusterResult[];
  humans: HumanClusterResult[];
  unknownClusters: number;
  pointsInput: number;
  pointsAfterVoxel: number;
  pointsAfterHeightFilter: number;
  threshold: number;
}

function centroidOf(points: Point3[]): Point3 {
  if (points.length === 0) return { x: 0, y: 0, z: 0 };
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
    z += p.z;
  }
  return { x: x / points.length, y: y / points.length, z: z / points.length };
}

function voxelDownsample(points: Point3[], cellSize: number): Point3[] {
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
 * Vollständige Wand-vs.-Mensch-Klassifikation (Stufen 1–3).
 * Deterministisch; erfindet keine Cluster – ohne ausreichende Daten
 * wird UNKNOWN gemeldet.
 */
export function classifyWallsAndHumans(
  points: Point3[],
  options: { params?: Partial<WallHumanParams>; distanceCategory?: DistanceCategory; motion?: MotionEvidence; ransacSeed?: number } = {},
): WallHumanClassification {
  const params: WallHumanParams = { ...DEFAULT_WALL_HUMAN_PARAMS, ...(options.params ?? {}) };
  const category = options.distanceCategory ?? 'near';
  const threshold = category === 'far' ? params.planarityThresholdFar : params.planarityThresholdNear;

  const result: WallHumanClassification = {
    walls: [],
    humans: [],
    unknownClusters: 0,
    pointsInput: points.length,
    pointsAfterVoxel: 0,
    pointsAfterHeightFilter: 0,
    threshold,
  };
  if (points.length < 3) return result;

  // Stufe 1: Voxel-Grid + Höhenfilter + Clustering
  const vox = voxelDownsample(points, params.voxelSize);
  result.pointsAfterVoxel = vox.length;
  const heightFiltered = vox.filter((p) => p.z >= params.minZ && p.z <= params.maxZ);
  result.pointsAfterHeightFilter = heightFiltered.length;

  const clustered = dbscan(heightFiltered, params.clusterDistance, params.minClusterSize);

  // Stufe 2: RANSAC über alle Punkte (erweiterter Radius erfasst auch
  // teilweise verdeckte Wände). Als Wandquelle werden nur Ebenen
  // akzeptiert, die (a) planar sind UND (b) räumlich großflächig — so
  // werden schmale Strukturen (z. B. horizontale Punkt-Ringe einer Person)
  // nicht fälschlich als Wand übernommen.
  const planes = ransacPlanes(points, { maxPlanes: 20, distThreshold: params.voxelSize, seed: options.ransacSeed });
  const wallPointsFromRansac: Point3[] = [];
  for (const plane of planes) {
    const inlierPoints = plane.inlierIndices.map((idx) => points[idx]);
    if (inlierPoints.length < params.minClusterSize) continue;
    if (planarityScore(inlierPoints) <= threshold) continue;
    const extent = spatialExtent(inlierPoints);
    const largeDims = extent.filter((d) => d >= 0.8).length;
    if (largeDims < 2) continue; // keine großflächige Wand
    for (const p of inlierPoints) wallPointsFromRansac.push(p);
  }

  for (const indices of clustered.clusters) {
    const clusterPoints = indices.map((i) => heightFiltered[i]);
    const score = planarityScore(clusterPoints);

    if (score > threshold) {
      // planar → Wand
      const confidence = Math.max(0, Math.min(1, (score - threshold) / (1 - threshold)));
      result.walls.push({ indices, planarity: Number(score.toFixed(3)), confidence: Number(confidence.toFixed(3)) });
    } else {
      // nicht-planar → Mensch-Kandidat mit Zylinderfilter + Plausibilität
      const centroid = centroidOf(clusterPoints);
      const cyl = cylinderFilter(clusterPoints, centroid, params.cylinderRadius, params.cylinderHeight);
      if (cyl.length < clusterPoints.length * 0.5) {
        result.unknownClusters++;
        continue;
      }
      const validation = validateHumanCluster(cyl, params);
      if (!validation.ok) {
        result.unknownClusters++;
        continue;
      }
      // Stufe 3: Bewegungs-Evidenz (optional, reale Messwerte)
      let confidence = Math.max(0, Math.min(1, (threshold - score) / threshold));
      const motion = options.motion;
      if (motion) {
        const breathingOk = motion.breathingHz !== undefined && motion.breathingHz >= 0.15 && motion.breathingHz <= 0.4;
        const movingOk = motion.dopplerVelocity !== undefined && motion.dopplerVelocity > 0.2;
        if (breathingOk || movingOk) confidence = Math.min(1, confidence + 0.15);
        if (motion.dopplerVelocity === 0 && motion.breathingHz === undefined) {
          confidence = Math.max(0, confidence - 0.2);
        }
      }
      result.humans.push({
        indices,
        centroid,
        planarity: Number(score.toFixed(3)),
        confidence: Number(confidence.toFixed(3)),
        validation,
      });
    }
  }

  // Wand-Dilation: verbleibende Mensch-Kandidaten ohne Wand-Buffer-Punkte
  if (wallPointsFromRansac.length > 0) {
    for (const human of result.humans) {
      const humanPoints = human.indices.map((i) => heightFiltered[i]);
      const withoutWall = removeWallPoints(humanPoints, wallPointsFromRansac, params.wallDilationRadius);
      if (withoutWall.length < humanPoints.length * 0.3) {
        // Cluster besteht fast nur aus Wand-Buffer → verwerfen
        human.confidence = 0;
      }
    }
    result.humans = result.humans.filter((h) => h.confidence > 0);
  }

  return result;
}
