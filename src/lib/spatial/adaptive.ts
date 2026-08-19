/**
 * 88P3dKart – Adaptives Rendering (Spezifikation §5.2).
 *
 * Frame-Gate mit echter FPS-Messung: sinkt die gemessene Rate, wird das
 * Ziel reduziert (30 → 25 → 20 → 15 FPS), steigt sie, wird wieder
 * hochgeregelt. Keine Simulation — arbeitet mit echten Zeitstempeln.
 */

export class AdaptiveFrameGate {
  private targetFps = 30;
  private frameCount = 0;
  private windowStart: number;
  private measuredFps = 30;

  constructor(now: number = Date.now()) {
    this.windowStart = now;
  }

  get target(): number {
    return this.targetFps;
  }

  get fps(): number {
    return this.measuredFps;
  }

  /** true, wenn der nächste Frame gerendert werden darf. */
  shouldRender(now: number): boolean {
    const minInterval = 1000 / this.targetFps;
    if (now - this.lastFrame < minInterval) return false;
    this.lastFrame = now;
    this.frameCount++;

    const elapsed = now - this.windowStart;
    if (elapsed >= 1000) {
      this.measuredFps = Math.round((this.frameCount * 1000) / elapsed);
      this.adjust();
      this.frameCount = 0;
      this.windowStart = now;
    }
    return true;
  }

  private lastFrame = 0;

  private adjust(): void {
    if (this.measuredFps < 15) this.targetFps = 15;
    else if (this.measuredFps < 20) this.targetFps = 20;
    else if (this.measuredFps < 25) this.targetFps = 25;
    else if (this.measuredFps >= 28 && this.targetFps < 30) this.targetFps += 5;
    if (this.targetFps > 30) this.targetFps = 30;
  }
}

/** Scan-Intervalle nach Bewegungszustand (Batterieoptimierung). */
export type ScanState = 'moving' | 'standing' | 'night' | 'emergency';

export function scanIntervalForState(state: ScanState): number {
  switch (state) {
    case 'moving':
      return 1000;
    case 'standing':
      return 5000;
    case 'night':
      return 60000;
    case 'emergency':
      return 100;
  }
}
