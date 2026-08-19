/**
 * 88P3dKart – Float16-Komprimierung für Punktwolken (Spezifikation §4.2).
 *
 * Echte IEEE-754-Half-Precision-Konvertierung: halbiert den Speicher
 * von Positions-Attributen (3 × 4 Byte → 3 × 2 Byte pro Punkt).
 */

/** Float32 → Float16 (als 16-Bit-Ganzzahl). */
export function floatToHalf(value: number): number {
  const f32 = new Float32Array(1);
  f32[0] = value;
  const bits = new Uint32Array(f32.buffer)[0];

  const sign = (bits >>> 31) & 0x1;
  const exp = (bits >>> 23) & 0xff;
  const mant = bits & 0x7fffff;

  if (exp === 0xff) {
    // Inf/NaN
    return (sign << 15) | 0x7c00 | (mant !== 0 ? 0x200 : 0);
  }
  if (exp === 0) {
    // ±0 / Float32-Subnormal → ±0 in Half
    return sign << 15;
  }

  const newExp = exp - 127 + 15;
  if (newExp >= 0x1f) {
    return (sign << 15) | 0x7c00; // Overflow → Inf
  }
  if (newExp <= 0) {
    // Underflow → Half-Subnormal
    if (newExp < -10) return sign << 15;
    const subMant = (mant | 0x800000) >> (1 - newExp + 13);
    return (sign << 15) | subMant;
  }
  return (sign << 15) | (newExp << 10) | (mant >> 13);
}

/** Float16 (16-Bit-Ganzzahl) → Float32. */
export function halfToFloat(half: number): number {
  const sign = (half >>> 15) & 0x1;
  const exp = (half >>> 10) & 0x1f;
  let mant = half & 0x3ff;

  if (exp === 0x1f) {
    return mant !== 0 ? Number.NaN : sign ? -Infinity : Infinity;
  }
  if (exp === 0) {
    if (mant === 0) return sign ? -0 : 0;
    // Subnormal → normalisieren
    let e = -1;
    do {
      mant <<= 1;
      e++;
    } while ((mant & 0x400) === 0);
    mant &= 0x3ff;
    const value = Math.pow(2, -14 - e) * (1 + mant / 1024);
    return sign ? -value : value;
  }
  const value = Math.pow(2, exp - 15) * (1 + mant / 1024);
  return sign ? -value : value;
}

/** Float32Array (xyz-Tripel) → Uint16Array (Half-Precision). */
export function compressPositions(positions: Float32Array): Uint16Array {
  const out = new Uint16Array(positions.length);
  for (let i = 0; i < positions.length; i++) {
    out[i] = floatToHalf(positions[i]);
  }
  return out;
}

/** Uint16Array → Float32Array. */
export function decompressPositions(halves: Uint16Array): Float32Array {
  const out = new Float32Array(halves.length);
  for (let i = 0; i < halves.length; i++) {
    out[i] = halfToFloat(halves[i]);
  }
  return out;
}
