/**
 * 88P3dKart – Export-Formate (reale Dateierzeugung).
 *
 * Unterstützt: PLY (ASCII), OBJ, STL (ASCII), GLTF 2.0 (JSON mit
 * eingebettetem Base64-Buffer). IFC erfordert eine native Bibliothek
 * und meldet die echte Anforderung. Personen-/Tier-Voxel werden vor
 * jedem Export gefiltert (DSGVO).
 */

import { SpatialVoxel } from './persistence';

export interface ExportPoint {
  x: number;
  y: number;
  z: number;
  /** hex z. B. #888888 */
  color: string;
  semanticType: string;
}

export const SUPPORTED_EXPORT_FORMATS = ['ply', 'obj', 'stl', 'gltf'] as const;
export type ExportFormat = (typeof SUPPORTED_EXPORT_FORMATS)[number];

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const num = parseInt(v, 16);
  if (Number.isNaN(num)) return [136, 136, 136];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/** DSGVO-Filter: Personen/Tiere werden niemals exportiert. */
export function filterForExport(voxels: SpatialVoxel[]): SpatialVoxel[] {
  return voxels.filter(
    (v) => !['person', 'animal', 'moving_person'].includes(v.semanticType),
  );
}

export function toPoints(voxels: SpatialVoxel[]): ExportPoint[] {
  return filterForExport(voxels).map((v) => ({
    x: v.x,
    y: v.y,
    z: v.z,
    color: v.color,
    semanticType: v.semanticType,
  }));
}

// ─── PLY (ASCII) ─────────────────────────────────────────────

export function exportPly(points: ExportPoint[]): string {
  const lines = [
    'ply',
    'format ascii 1.0',
    'comment 88P3dKart Export (personenbereinigt)',
    `element vertex ${points.length}`,
    'property float x',
    'property float y',
    'property float z',
    'property uchar red',
    'property uchar green',
    'property uchar blue',
    'end_header',
  ];
  for (const p of points) {
    const [r, g, b] = hexToRgb(p.color);
    lines.push(`${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} ${r} ${g} ${b}`);
  }
  return lines.join('\n');
}

// ─── OBJ ─────────────────────────────────────────────────────

export function exportObj(points: ExportPoint[], voxelSize = 0.05): string {
  const lines = ['# 88P3dKart OBJ-Export (personenbereinigt)'];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const s = voxelSize / 2;
    lines.push(`o voxel_${i}`);
    lines.push(`v ${(p.x - s).toFixed(3)} ${(p.y - s).toFixed(3)} ${(p.z - s).toFixed(3)}`);
    lines.push(`v ${(p.x + s).toFixed(3)} ${(p.y - s).toFixed(3)} ${(p.z - s).toFixed(3)}`);
    lines.push(`v ${(p.x + s).toFixed(3)} ${(p.y + s).toFixed(3)} ${(p.z - s).toFixed(3)}`);
    lines.push(`v ${(p.x - s).toFixed(3)} ${(p.y + s).toFixed(3)} ${(p.z - s).toFixed(3)}`);
    lines.push(`v ${(p.x - s).toFixed(3)} ${(p.y - s).toFixed(3)} ${(p.z + s).toFixed(3)}`);
    lines.push(`v ${(p.x + s).toFixed(3)} ${(p.y - s).toFixed(3)} ${(p.z + s).toFixed(3)}`);
    lines.push(`v ${(p.x + s).toFixed(3)} ${(p.y + s).toFixed(3)} ${(p.z + s).toFixed(3)}`);
    lines.push(`v ${(p.x - s).toFixed(3)} ${(p.y + s).toFixed(3)} ${(p.z + s).toFixed(3)}`);
    const o = i * 8;
    lines.push(
      `f ${o + 1} ${o + 2} ${o + 3} ${o + 4}`,
      `f ${o + 5} ${o + 6} ${o + 7} ${o + 8}`,
      `f ${o + 1} ${o + 2} ${o + 6} ${o + 5}`,
      `f ${o + 2} ${o + 3} ${o + 7} ${o + 6}`,
      `f ${o + 3} ${o + 4} ${o + 8} ${o + 7}`,
      `f ${o + 4} ${o + 1} ${o + 5} ${o + 8}`,
    );
  }
  return lines.join('\n');
}

// ─── STL (ASCII) ─────────────────────────────────────────────

export function exportStl(points: ExportPoint[], voxelSize = 0.05): string {
  const lines = ['solid p3dkart'];
  const s = voxelSize / 2;
  const faces: Array<[number[], number[], number[]]> = [];
  for (const p of points) {
    const c = [p.x, p.y, p.z];
    const corners = [
      [c[0] - s, c[1] - s, c[2] - s],
      [c[0] + s, c[1] - s, c[2] - s],
      [c[0] + s, c[1] + s, c[2] - s],
      [c[0] - s, c[1] + s, c[2] - s],
      [c[0] - s, c[1] - s, c[2] + s],
      [c[0] + s, c[1] - s, c[2] + s],
      [c[0] + s, c[1] + s, c[2] + s],
      [c[0] - s, c[1] + s, c[2] + s],
    ];
    const quads = [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
    ];
    for (const q of quads) {
      faces.push([corners[q[0]], corners[q[1]], corners[q[2]]]);
      faces.push([corners[q[0]], corners[q[2]], corners[q[3]]]);
    }
  }
  for (const [a, b, c] of faces) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    lines.push(`facet normal ${n[0].toFixed(4)} ${n[1].toFixed(4)} ${n[2].toFixed(4)}`);
    lines.push('  outer loop');
    for (const v of [a, b, c]) {
      lines.push(`    vertex ${v[0].toFixed(3)} ${v[1].toFixed(3)} ${v[2].toFixed(3)}`);
    }
    lines.push('  endloop', 'endfacet');
  }
  lines.push('endsolid p3dkart');
  return lines.join('\n');
}

// ─── GLTF 2.0 (JSON mit eingebettetem Buffer) ────────────────

export function exportGltf(points: ExportPoint[]): string {
  // Buffer bauen: POSITION (float32 ×3) + COLOR_0 (float32 ×3)
  const posBytes = points.length * 3 * 4;
  const buffer = new ArrayBuffer(posBytes * 2);
  const posView = new Float32Array(buffer, 0, points.length * 3);
  const colView = new Float32Array(buffer, posBytes, points.length * 3);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  points.forEach((p, i) => {
    posView[i * 3] = p.x;
    posView[i * 3 + 1] = p.y;
    posView[i * 3 + 2] = p.z;
    const [r, g, b] = hexToRgb(p.color);
    colView[i * 3] = r / 255;
    colView[i * 3 + 1] = g / 255;
    colView[i * 3 + 2] = b / 255;
    for (let k = 0; k < 3; k++) {
      const v = [p.x, p.y, p.z][k];
      min[k] = Math.min(min[k], v);
      max[k] = Math.max(max[k], v);
    }
  });
  const b64 = bufferToBase64(buffer);

  const gltf = {
    asset: { version: '2.0', generator: '88P3dKart (personenbereinigt)' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'p3dkart_pointcloud' }],
    meshes: [
      {
        primitives: [
          { attributes: { POSITION: 0, COLOR_0: 1 }, mode: 0, material: 0 },
        ],
      },
    ],
    materials: [
      {
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: 0,
          roughnessFactor: 1,
        },
      },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: points.length,
        type: 'VEC3',
        min: points.length > 0 ? min : [0, 0, 0],
        max: points.length > 0 ? max : [0, 0, 0],
      },
      { bufferView: 1, componentType: 5126, count: points.length, type: 'VEC3' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes },
      { buffer: 0, byteOffset: posBytes, byteLength: posBytes },
    ],
    buffers: [{ uri: `data:application/octet-stream;base64,${b64}`, byteLength: buffer.byteLength }],
  };
  return JSON.stringify(gltf, null, 2);
}

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

// ─── Dispatcher ──────────────────────────────────────────────

export function exportSpatial(
  format: string,
  voxels: SpatialVoxel[],
): { ok: boolean; content?: string; mimeType?: string; error?: string } {
  const points = toPoints(voxels);
  switch (format) {
    case 'ply':
      return { ok: true, content: exportPly(points), mimeType: 'text/plain' };
    case 'obj':
      return { ok: true, content: exportObj(points), mimeType: 'text/plain' };
    case 'stl':
      return { ok: true, content: exportStl(points), mimeType: 'text/plain' };
    case 'gltf':
    case 'glb':
      return { ok: true, content: exportGltf(points), mimeType: 'model/gltf+json' };
    case 'ifc':
      return {
        ok: false,
        error: 'IFC-Export erfordert eine native IFC-Bibliothek (nicht im WebView verfügbar).',
      };
    default:
      return { ok: false, error: `Format nicht unterstützt: ${format}` };
  }
}
