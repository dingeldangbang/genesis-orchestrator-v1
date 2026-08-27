import { describe, expect, it } from 'vitest';
import {
  KalmanFilter,
  LoRaSignalProcessor,
  MedianFilter,
  MovingAverageFilter,
  hampelFilter,
} from './filters';

describe('88P3dKart – Kalman-Filter (RSSI)', () => {
  it('konvergiert gegen eine konstante Messung', () => {
    const kf = new KalmanFilter();
    let out = 0;
    for (let i = 0; i < 30; i++) out = kf.update(-70);
    expect(out).toBeCloseTo(-70, 1);
    expect(kf.state.rssi).toBeCloseTo(-70, 1);
  });

  it('dämpft einzelne Ausreißer (gefiltert näher am Rausch-Mittel als am Spike)', () => {
    const kf = new KalmanFilter({ q: 0.01, r: 8 });
    for (let i = 0; i < 25; i++) kf.update(-70);
    const filtered = kf.update(-40); // 30-dBm-Spike
    expect(Math.abs(filtered - -70)).toBeLessThan(Math.abs(-40 - -70));
    expect(filtered).toBeLessThan(-50);
  });

  it('adaptive R-Anpassung reagiert auf Messvarianz', () => {
    const kf = new KalmanFilter({ r: 4 });
    expect(kf.state.r).toBe(4);
    // Konstante Folge → Varianz 0 → R fällt auf den Minimalwert 0,5.
    for (let i = 0; i < 8; i++) kf.update(-70);
    expect(kf.state.r).toBeCloseTo(0.5, 6);
    // Starke Streuung → R steigt mit der Varianz.
    for (let i = 0; i < 8; i++) kf.update(i % 2 === 0 ? -50 : -90);
    expect(kf.state.r).toBeGreaterThan(100);
  });

  it('Rate-Zustand folgt einer Rampe (RSSI sinkt konstant)', () => {
    const kf = new KalmanFilter({ q: 0.05, r: 0.5 });
    let rssi = -60;
    for (let i = 0; i < 40; i++) {
      rssi -= 0.5;
      kf.update(rssi);
    }
    expect(kf.state.rate).toBeLessThan(-0.1);
  });
});

describe('88P3dKart – Median & Moving Average', () => {
  it('MedianFilter entfernt Spitzen im Fenster', () => {
    const mf = new MedianFilter(5);
    mf.push(10);
    mf.push(10);
    mf.push(10);
    const withSpike = mf.push(1000);
    expect(withSpike).toBe(10);
    expect(mf.push(10)).toBe(10);
  });

  it('MovingAverageFilter mittelt über das Fenster', () => {
    const ma = new MovingAverageFilter(3);
    expect(ma.push(1)).toBeCloseTo(1, 6);
    expect(ma.push(2)).toBeCloseTo(1.5, 6);
    expect(ma.push(3)).toBeCloseTo(2, 6);
    expect(ma.push(6)).toBeCloseTo((2 + 3 + 6) / 3, 6);
  });

  it('LoRa-Kette (Median → Mittelwert) stabilisiert verrauschte RSSI-Werte', () => {
    const proc = new LoRaSignalProcessor();
    const raw = [-72, -71, -95, -73, -70, -72, -73, -120, -71, -72, -72, -73];
    const outputs = raw.map((v) => proc.processRSSI(v));
    const last = outputs[outputs.length - 1];
    expect(last).toBeGreaterThan(-80);
    expect(last).toBeLessThan(-65);
  });
});

describe('88P3dKart – Hampel-Filter', () => {
  it('erkennt und ersetzt Ausreißer durch den Fenster-Median', () => {
    const values = [10, 10.1, 9.9, 10, 100, 10.2, 9.8, 10, 10.1, 9.9, 10];
    const { corrected, outlierIndices } = hampelFilter(values, 3, 3);
    expect(outlierIndices).toContain(4);
    expect(corrected[4]).toBeCloseTo(10, 1);
  });

  it('lässt saubere Messungen unverändert', () => {
    const values = [10, 10.1, 9.9, 10, 10.2, 9.8, 10];
    const { corrected, outlierIndices } = hampelFilter(values, 3, 3);
    expect(outlierIndices).toHaveLength(0);
    expect(corrected).toEqual(values);
  });
});
