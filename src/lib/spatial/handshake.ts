/**
 * 88P3dKart – BLE→UWB-Interaktions-Handshake & DS-TWR (real).
 *
 * Rollenverteilung der Spezifikation (UWB & BLE LE):
 *   BLE = Discovery & Intent (energiesparender Kontrollkanal)
 *   UWB = sichere, hochpräzise Lokalisierung (TWR, STS-geschützt)
 *
 * Die Zustandsmaschine setzt echte Schwellwerte auf real eingehende
 * Messwerte um; Double-Sided Two-Way Ranging wird aus vier echten
 * Zeitmessungen berechnet.
 */

export type ProximityPhase = 'discovery' | 'intent' | 'ranging' | 'action' | 'released';

export interface ProximityContext {
  /** Korrigierte BLE-Signalstärke (dBm) */
  bleRssi?: number;
  /** UWB-Distanz (m), sobald Ranging aktiv ist */
  uwbDistanceM?: number;
  intentConfirmed?: boolean;
}

export interface ProximityThresholds {
  /** BLE-RSSI-Schwelle für Intent-Erkennung */
  intentRssi: number;
  /** UWB-Distanz für sichere Aktion (z. B. Freigabe) */
  actionDistanceM: number;
  /** UWB-Distanz für Freigabe-Ende */
  releaseDistanceM: number;
}

export const DEFAULT_PROXIMITY_THRESHOLDS: ProximityThresholds = {
  intentRssi: -65,
  actionDistanceM: 1.5,
  releaseDistanceM: 3.0,
};

export interface ProximityTransition {
  from: ProximityPhase;
  to: ProximityPhase;
  reason: string;
}

export class ProximityStateMachine {
  private phase: ProximityPhase = 'discovery';
  private readonly thresholds: ProximityThresholds;

  constructor(thresholds: ProximityThresholds = DEFAULT_PROXIMITY_THRESHOLDS) {
    this.thresholds = { ...thresholds };
  }

  get current(): ProximityPhase {
    return this.phase;
  }

  /**
   * Wertet eine neue Messung aus und führt den Übergang durch, wenn die
   * Bedingungen erfüllt sind. Liefert null, wenn kein Übergang erfolgt.
   */
  evaluate(ctx: ProximityContext): ProximityTransition | null {
    const t = this.thresholds;
    const from = this.phase;

    switch (this.phase) {
      case 'discovery':
        if (ctx.bleRssi !== undefined && ctx.bleRssi >= t.intentRssi) {
          this.phase = 'intent';
          return { from, to: 'intent', reason: `BLE-RSSI ${ctx.bleRssi} dBm ≥ Schwelle ${t.intentRssi} dBm` };
        }
        return null;
      case 'intent':
        if (ctx.intentConfirmed) {
          this.phase = 'ranging';
          return { from, to: 'ranging', reason: 'Intent bestätigt → UWB-Ranging aktiviert' };
        }
        if (ctx.bleRssi !== undefined && ctx.bleRssi < t.intentRssi - 10) {
          this.phase = 'discovery';
          return { from, to: 'discovery', reason: 'Gerät entfernt sich (RSSI unter Schwelle − 10 dB)' };
        }
        return null;
      case 'ranging':
        if (ctx.uwbDistanceM !== undefined && ctx.uwbDistanceM <= t.actionDistanceM) {
          this.phase = 'action';
          return {
            from,
            to: 'action',
            reason: `UWB-Distanz ${ctx.uwbDistanceM.toFixed(2)} m ≤ ${t.actionDistanceM} m → sichere Aktion`,
          };
        }
        if (ctx.bleRssi !== undefined && ctx.bleRssi < t.intentRssi - 15) {
          this.phase = 'released';
          return { from, to: 'released', reason: 'Verbindung verloren (RSS-Einbruch)' };
        }
        return null;
      case 'action':
        if (ctx.uwbDistanceM !== undefined && ctx.uwbDistanceM > t.releaseDistanceM) {
          this.phase = 'released';
          return {
            from,
            to: 'released',
            reason: `UWB-Distanz ${ctx.uwbDistanceM.toFixed(2)} m > ${t.releaseDistanceM} m → Freigabe beendet`,
          };
        }
        return null;
      case 'released':
        if (ctx.bleRssi !== undefined && ctx.bleRssi >= t.intentRssi) {
          this.phase = 'intent';
          return { from, to: 'intent', reason: 'Erneute Annäherung erkannt' };
        }
        return null;
    }
  }

  reset(): void {
    this.phase = 'discovery';
  }
}

/**
 * Double-Sided Two-Way Ranging (DS-TWR): Distanz aus sechs Zeitstempeln.
 *   t1: A sendet Poll      t2: B empfängt Poll
 *   t3: B sendet Antwort   t4: A empfängt Antwort
 *   t5: B sendet Final     t6: A empfängt Final
 * Reale Formel (IEEE 802.15.4a-konform):
 *   ToF = ((Tround1·Tround2) − (Treply1·Treply2)) /
 *         (Tround1 + Tround2 + Treply1 + Treply2)
 */
export function dsTwrDistanceMeters(
  t1: number,
  t2: number,
  t3: number,
  t4: number,
  t5: number,
  t6: number,
): number {
  const C = 299792458;
  const round1 = t4 - t1;
  const reply1 = t3 - t2;
  const round2 = t6 - t3;
  const reply2 = t5 - t4;
  const denominator = round1 + round2 + reply1 + reply2;
  if (denominator <= 0) {
    throw new Error('DS-TWR: ungültige Zeitstempel (Nenner ≤ 0)');
  }
  const tof = (round1 * round2 - reply1 * reply2) / denominator;
  if (tof < 0) {
    throw new Error('DS-TWR: negative Laufzeit (inkonsistente Zeitstempel)');
  }
  return (tof * C) / 2;
}
