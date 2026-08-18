/**
 * 88P3dKart – Multi-Sensor-Fusion (reale Algorithmen).
 *
 * - Extended Kalman Filter (2D, konstante Geschwindigkeit) mit
 *   NIS-basierter adaptiver Messrausch-Anpassung (χ²-Gate)
 * - Partikel-Filter mit Gauß-Likelihood und systematischem Resampling
 */

import { Point2D } from './positioning';

// ─── EKF (2D, konstante Geschwindigkeit) ─────────────────────

export interface EkfMeasurement {
  x: number;
  y: number;
}

export class Ekf2D {
  // Zustand [x, y, vx, vy]
  private x: number[] = [0, 0, 0, 0];
  private P: number[][] = Array.from({ length: 4 }, (_, i) =>
    Array.from({ length: 4 }, (_, j) => (i === j ? 1 : 0)),
  );
  private q = 0.05; // Prozessrauschen
  private r = 0.25; // Messrauschen (σ²)
  private initialized = false;
  private readonly chi2Gate: number; // χ²(0.95, df=2) ≈ 5.991
  private readonly adjustFactor: number;

  constructor(options: { q?: number; r?: number; chi2Gate?: number; adjustFactor?: number } = {}) {
    this.q = options.q ?? 0.05;
    this.r = options.r ?? 0.25;
    this.chi2Gate = options.chi2Gate ?? 5.991;
    this.adjustFactor = options.adjustFactor ?? 1.5;
  }

  get state(): { position: Point2D; velocity: Point2D; r: number } {
    return {
      position: { x: this.x[0], y: this.x[1] },
      velocity: { x: this.x[2], y: this.x[3] },
      r: this.r,
    };
  }

  predict(dt: number): void {
    if (!this.initialized) return;
    // x = F·x
    this.x[0] += dt * this.x[2];
    this.x[1] += dt * this.x[3];
    // P = F·P·Fᵀ + Q
    const P = this.P;
    const dt2 = dt * dt;
    const q = this.q;
    const newP = P.map((row) => [...row]);
    newP[0][0] = P[0][0] + dt * (P[2][0] + P[0][2]) + dt2 * P[2][2] + q;
    newP[0][2] = P[0][2] + dt * P[2][2];
    newP[2][0] = newP[0][2];
    newP[1][1] = P[1][1] + dt * (P[3][1] + P[1][3]) + dt2 * P[3][3] + q;
    newP[1][3] = P[1][3] + dt * P[3][3];
    newP[3][1] = newP[1][3];
    newP[2][2] = P[2][2] + q;
    newP[3][3] = P[3][3] + q;
    this.P = newP;
  }

  /**
   * Mess-Update mit NIS-Gate (Innovations-Konsistenzprüfung):
   * inkonsistente Messungen werden verworfen (Fallback-Strategie).
   */
  update(z: EkfMeasurement, dt = 1): { accepted: boolean; nis: number } {
    if (!this.initialized) {
      this.x = [z.x, z.y, 0, 0];
      this.initialized = true;
      return { accepted: true, nis: 0 };
    }
    this.predict(dt);

    const innX = z.x - this.x[0];
    const innY = z.y - this.x[1];
    const S00 = this.P[0][0] + this.r;
    const S11 = this.P[1][1] + this.r;
    const nis = (innX * innX) / S00 + (innY * innY) / S11;

    if (nis > this.chi2Gate) {
      // Messung inkonsistent → R erhöhen und Messung verwerfen
      this.r *= this.adjustFactor;
      return { accepted: false, nis };
    }
    if (nis < this.chi2Gate / 4) {
      // Sehr konsistent → R vorsichtig verringern
      this.r = Math.max(0.01, this.r / this.adjustFactor);
    }

    // K = P·Hᵀ·S⁻¹ (H = [[1,0,0,0],[0,1,0,0]])
    const k0 = this.P[0][0] / S00;
    const k2 = this.P[2][0] / S00;
    const k1 = this.P[1][1] / S11;
    const k3 = this.P[3][1] / S11;

    this.x[0] += k0 * innX;
    this.x[2] += k2 * innX;
    this.x[1] += k1 * innY;
    this.x[3] += k3 * innY;

    // P = (I − K·H)·P
    const P = this.P;
    this.P = P.map((row, iRow) =>
      row.map((v, j) => {
        let sub = 0;
        if (j === 0) sub = (iRow === 0 ? k0 : iRow === 2 ? k2 : 0) * P[0][0] + 0;
        if (j === 1) sub = (iRow === 1 ? k1 : iRow === 3 ? k3 : 0) * P[1][1];
        return v - sub;
      }),
    );
    // (I−KH) vereinfacht für diagonale H:
    this.P[0][0] = (1 - k0) * P[0][0];
    this.P[2][0] = P[2][0] - k2 * P[0][0];
    this.P[0][2] = this.P[2][0];
    this.P[1][1] = (1 - k1) * P[1][1];
    this.P[3][1] = P[3][1] - k3 * P[1][1];
    this.P[1][3] = this.P[3][1];

    return { accepted: true, nis };
  }
}

// ─── Partikel-Filter (systematisches Resampling) ─────────────

export interface Particle {
  x: number;
  y: number;
  weight: number;
}

export class ParticleFilter2D {
  private particles: Particle[] = [];

  constructor(
    private readonly numParticles = 100,
    private readonly spread = 5,
  ) {}

  /** Initialisierung über einen echten Bereich (Bounds des Raums). */
  initialize(bounds: { minX: number; minY: number; maxX: number; maxY: number }): void {
    const w = 1 / this.numParticles;
    this.particles = Array.from({ length: this.numParticles }, () => ({
      x: bounds.minX + Math.random() * (bounds.maxX - bounds.minX),
      y: bounds.minY + Math.random() * (bounds.maxY - bounds.minY),
      weight: w,
    }));
  }

  /** Bewegungsvorhersage (z. B. aus IMU/Dead-Reckoning). */
  predict(dx: number, dy: number, noise = 0.1): void {
    for (const p of this.particles) {
      p.x += dx + gaussianNoise() * noise;
      p.y += dy + gaussianNoise() * noise;
    }
  }

  /**
   * Update mit realen Distanzmessungen zu Ankern
   * (Gauß-Likelihood je Messung), anschließend systematisches Resampling.
   */
  update(anchors: Array<{ x: number; y: number; distance: number }>, sigma = 0.5): void {
    if (this.particles.length === 0) return;
    for (const p of this.particles) {
      let likelihood = 1;
      for (const a of anchors) {
        const d = Math.hypot(p.x - a.x, p.y - a.y);
        const diff = d - a.distance;
        likelihood *= Math.exp(-(diff * diff) / (2 * sigma * sigma));
      }
      p.weight *= likelihood;
    }
    const total = this.particles.reduce((s, p) => s + p.weight, 0);
    if (total <= 0 || !Number.isFinite(total)) {
      // Degeneration → gleichmäßig neu initialisieren über aktuelle Streuung
      const xs = this.particles.map((p) => p.x);
      const ys = this.particles.map((p) => p.y);
      this.initialize({
        minX: Math.min(...xs) - this.spread,
        minY: Math.min(...ys) - this.spread,
        maxX: Math.max(...xs) + this.spread,
        maxY: Math.max(...ys) + this.spread,
      });
      return;
    }
    for (const p of this.particles) p.weight /= total;
    this.systematicResample();
  }

  private systematicResample(): void {
    const n = this.particles.length;
    const cumulative: number[] = [];
    let acc = 0;
    for (const p of this.particles) {
      acc += p.weight;
      cumulative.push(acc);
    }
    const u0 = Math.random() / n;
    const next: Particle[] = [];
    let idx = 0;
    for (let i = 0; i < n; i++) {
      const u = u0 + i / n;
      while (idx < n - 1 && cumulative[idx] < u) idx++;
      next.push({ x: this.particles[idx].x, y: this.particles[idx].y, weight: 1 / n });
    }
    this.particles = next;
  }

  /** Gewichteter Schätzwert (reale Ausgabe des Filters). */
  estimate(): Point2D | null {
    if (this.particles.length === 0) return null;
    let x = 0;
    let y = 0;
    for (const p of this.particles) {
      x += p.weight * p.x;
      y += p.weight * p.y;
    }
    return { x, y };
  }

  get count(): number {
    return this.particles.length;
  }
}

/** Box-Muller: echtes Gauß-Rauschen für Bewegungsmodelle. */
function gaussianNoise(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
