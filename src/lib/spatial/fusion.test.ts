import { describe, expect, it } from 'vitest';
import { Ekf2D, ParticleFilter2D } from './fusion';

describe('88P3dKart – EKF 2D (konstante Geschwindigkeit)', () => {
  it('initialisiert auf der ersten Messung', () => {
    const ekf = new Ekf2D();
    const res = ekf.update({ x: 3, y: -2 });
    expect(res.accepted).toBe(true);
    expect(ekf.state.position).toEqual({ x: 3, y: -2 });
    expect(ekf.state.velocity).toEqual({ x: 0, y: 0 });
  });

  it('folgt einer geradlinigen, gleichförmigen Bewegung', () => {
    const ekf = new Ekf2D({ q: 0.01, r: 0.25 });
    let x = 0;
    let y = 0;
    ekf.update({ x, y });
    for (let i = 0; i < 60; i++) {
      x += 1;
      y += 0.5;
      ekf.update({ x, y }, 1);
    }
    expect(ekf.state.position.x).toBeGreaterThan(x - 2);
    expect(ekf.state.position.x).toBeLessThan(x + 2);
    expect(ekf.state.position.y).toBeGreaterThan(y - 1);
    expect(ekf.state.position.y).toBeLessThan(y + 1);
    expect(ekf.state.velocity.x).toBeGreaterThan(0.5);
    expect(ekf.state.velocity.y).toBeGreaterThan(0.2);
  });

  it('NIS-χ²-Gate verwirft inkonsistente Messungen und erhöht R', () => {
    const ekf = new Ekf2D({ q: 0.001, r: 0.25, chi2Gate: 5.991 });
    ekf.update({ x: 0, y: 0 });
    for (let i = 0; i < 30; i++) ekf.update({ x: 0, y: 0 }, 1); // einschwingen
    const rBefore = ekf.state.r;
    const res = ekf.update({ x: 100, y: 100 }, 1); // extremer Ausreißer
    expect(res.accepted).toBe(false);
    expect(res.nis).toBeGreaterThan(5.991);
    expect(ekf.state.r).toBeGreaterThan(rBefore);
    // Position bleibt in der Nähe der konsistenten Messungen.
    expect(Math.abs(ekf.state.position.x)).toBeLessThan(5);
  });

  it('sehr konsistente Messungen senken R vorsichtig', () => {
    const ekf = new Ekf2D({ r: 2, chi2Gate: 5.991, adjustFactor: 1.5 });
    ekf.update({ x: 0, y: 0 });
    for (let i = 0; i < 10; i++) ekf.update({ x: 0, y: 0 }, 1);
    expect(ekf.state.r).toBeLessThan(2);
    expect(ekf.state.r).toBeGreaterThanOrEqual(0.01);
  });
});

describe('88P3dKart – Partikel-Filter (systematisches Resampling)', () => {
  it('initialisiert gleichgewichtete Partikel in den Bounds', () => {
    const pf = new ParticleFilter2D(50, 10);
    pf.initialize({ minX: 0, minY: 0, maxX: 10, maxY: 10 });
    expect(pf.count).toBe(50);
    const estimate = pf.estimate();
    expect(estimate).not.toBeNull();
    expect(estimate!.x).toBeGreaterThanOrEqual(0);
    expect(estimate!.x).toBeLessThanOrEqual(10);
    expect(estimate!.y).toBeGreaterThanOrEqual(0);
    expect(estimate!.y).toBeLessThanOrEqual(10);
  });

  it('lokalisiert einen Punkt aus echten Anker-Distanzen', () => {
    const pf = new ParticleFilter2D(400, 5);
    pf.initialize({ minX: -5, minY: -5, maxX: 15, maxY: 15 });
    const truth = { x: 5, y: 5 };
    const anchors = [
      { x: 0, y: 0, distance: Math.hypot(5, 5) },
      { x: 10, y: 0, distance: Math.hypot(5, -5) },
      { x: 0, y: 10, distance: Math.hypot(-5, 5) },
      { x: 10, y: 10, distance: Math.hypot(5, 5) },
    ];
    for (let round = 0; round < 6; round++) {
      pf.predict(0, 0, 0.05);
      pf.update(anchors, 0.4);
    }
    const estimate = pf.estimate();
    expect(estimate).not.toBeNull();
    expect(Math.hypot(estimate!.x - truth.x, estimate!.y - truth.y)).toBeLessThan(1.5);
  });
});
