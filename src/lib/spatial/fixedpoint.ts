/**
 * 88P3dKart – Fixed-Point-Arithmetik (Q16.16) für eingebettete Systeme.
 *
 * ESP32/CT45P-Umgebungen ohne FPU rechnen in Fixed-Point (Spezifikation
 * §6.1). Reale Ganzzahl-Arithmetik, verlustfrei für den Q16.16-Bereich.
 */

export const FIXED_SCALE = 65536; // 2^16

export type fixed_t = number; // int32-Repräsentation

export function fixedFromFloat(value: number): fixed_t {
  return Math.round(value * FIXED_SCALE) | 0;
}

export function fixedToFloat(value: fixed_t): number {
  return value / FIXED_SCALE;
}

export function fixedMult(a: fixed_t, b: fixed_t): fixed_t {
  // (a·b) >> 16 — über Number-Safe-Integer-Bereich sicher für Q16.16-Eingaben
  return Math.trunc((a * b) / FIXED_SCALE) | 0;
}

export function fixedDiv(a: fixed_t, b: fixed_t): fixed_t {
  if (b === 0) throw new Error('Fixed-Point-Division durch null');
  return Math.trunc((a * FIXED_SCALE) / b) | 0;
}

export function fixedAdd(a: fixed_t, b: fixed_t): fixed_t {
  return (a + b) | 0;
}

export function fixedSub(a: fixed_t, b: fixed_t): fixed_t {
  return (a - b) | 0;
}
