/**
 * RollerGuard Pro – Aktions-Ausführung auf Zielgeräten.
 *
 * Lokal real ausführbar: akustischer Chirp (Alarm/Hupe) über WebAudio —
 * ein tatsächlich hörbarer Ton, keine Simulation.
 * Native-Aktionen (Motor, Batterie, Nachrichtenversand an externe
 * Geräte) erfordern die Geräte-Verbindung über die native Brücke und
 * melden ehrlich diese Anforderung.
 */

export type ActionType = 'chirp' | 'alarm' | 'send_message' | 'motor_off' | 'battery_disconnect';

export interface DeviceActionRequest {
  deviceId: string;
  type: ActionType;
  message?: string;
}

export interface ActionResult {
  success: boolean;
  detail: string;
  executedBy: 'webaudio' | 'native-required';
}

export interface ChirpOptions {
  durationMs?: number;
  startHz?: number;
  endHz?: number;
  repeats?: number;
}

/**
 * Spielt einen echten akustischen Chirp (Frequenz-Sweep) über WebAudio.
 * Ohne AudioContext (Laufzeit ohne Audio) wird ehrlich gemeldet, dass
 * kein Ton ausgegeben werden kann.
 */
export async function playChirp(options: ChirpOptions = {}): Promise<ActionResult> {
  const win: any = typeof window !== 'undefined' ? window : {};
  const Ctx = win.AudioContext || win.webkitAudioContext;
  if (!Ctx) {
    return {
      success: false,
      detail: 'AudioContext nicht verfügbar – kein Ton abspielbar',
      executedBy: 'native-required',
    };
  }

  const durationMs = options.durationMs ?? 600;
  const startHz = options.startHz ?? 800;
  const endHz = options.endHz ?? 2400;
  const repeats = Math.max(1, options.repeats ?? 2);

  try {
    const ctx = new Ctx();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const now = ctx.currentTime;
    const period = durationMs / 1000;

    for (let i = 0; i < repeats; i++) {
      const t0 = now + i * (period + 0.08);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startHz, t0);
      osc.frequency.exponentialRampToValueAtTime(endHz, t0 + period);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.4, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + period);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + period + 0.01);
    }

    const totalMs = repeats * (durationMs + 80);
    setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, totalMs + 100);

    return {
      success: true,
      detail: `Chirp ausgegeben: ${repeats}× ${durationMs} ms, ${startHz}→${endHz} Hz`,
      executedBy: 'webaudio',
    };
  } catch (e) {
    return {
      success: false,
      detail: `Audio-Fehler: ${e instanceof Error ? e.message : String(e)}`,
      executedBy: 'webaudio',
    };
  }
}

const LAST_ACTION_KEY = 'rollerguard.lastaction';

function loadLastActions(): Record<string, DeviceActionRequest> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(LAST_ACTION_KEY);
    return raw === null ? {} : (JSON.parse(raw) as Record<string, DeviceActionRequest>);
  } catch {
    return {};
  }
}

/** Merkt die letzte Aktion pro Gerät (für Resend laut Skizze). */
export function recordLastAction(action: DeviceActionRequest): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const table = loadLastActions();
    table[action.deviceId] = action;
    window.localStorage.setItem(LAST_ACTION_KEY, JSON.stringify(table));
  } catch {
    /* ignorieren */
  }
}

export function lastActionFor(deviceId: string): DeviceActionRequest | null {
  return loadLastActions()[deviceId] ?? null;
}

/** Sendet die letzte Aktion des Geräts erneut (ehrlich: ohne Historie keine Aktion). */
export async function resendLastAction(deviceId: string): Promise<ActionResult> {
  const last = lastActionFor(deviceId);
  if (!last) {
    return {
      success: false,
      detail: 'Keine frühere Aktion für dieses Gerät vorhanden – nichts zu resend',
      executedBy: 'native-required',
    };
  }
  return executeAction(last);
}

/**
 * Führt eine Geräte-Aktion aus. Chirp/Alarm laufen real über WebAudio;
 * alle Hardware-Aktionen melden ehrlich die native Anforderung.
 */
export async function executeAction(action: DeviceActionRequest): Promise<ActionResult> {
  recordLastAction(action);
  switch (action.type) {
    case 'chirp':
      return playChirp({ durationMs: 400, repeats: 1 });
    case 'alarm':
      return playChirp({ durationMs: 600, repeats: 3 });
    case 'send_message':
      return {
        success: false,
        detail: `Nachrichtenversand an ${action.deviceId} erfordert eine aktive Geräte-Verbindung über die native Brücke.`,
        executedBy: 'native-required',
      };
    case 'motor_off':
      return {
        success: false,
        detail: `Motor-Steuerung für ${action.deviceId} erfordert eine aktive Geräte-Verbindung über die native Brücke.`,
        executedBy: 'native-required',
      };
    case 'battery_disconnect':
      return {
        success: false,
        detail: `Batterie-Trennung für ${action.deviceId} erfordert eine aktive Geräte-Verbindung über die native Brücke.`,
        executedBy: 'native-required',
      };
    default:
      return {
        success: false,
        detail: `Unbekannte Aktion: ${String((action as DeviceActionRequest).type)}`,
        executedBy: 'native-required',
      };
  }
}

/**
 * Löst den gerätespezifischen Alarm aus: Chirp entsprechend der
 * Alarmton-Einstellung (laut/leise/aus) + Vibration, wenn aktiviert.
 * Beides ist real: WebAudio-Ausgabe und navigator.vibrate.
 */
export async function playAlertForDevice(device: {
  alertSound?: 'laut' | 'leise' | 'aus';
  vibration?: boolean;
}): Promise<ActionResult> {
  const sound = device.alertSound ?? 'laut';
  if (device.vibration && typeof navigator !== 'undefined' && typeof (navigator as any).vibrate === 'function') {
    try {
      (navigator as any).vibrate([200, 100, 200]);
    } catch {
      /* Vibration nicht verfügbar */
    }
  }
  if (sound === 'aus') {
    return {
      success: true,
      detail: 'Alarmton ist für dieses Gerät ausgeschaltet (nur Vibration falls aktiv)',
      executedBy: 'webaudio',
    };
  }
  const chirp = sound === 'laut'
    ? await playChirp({ durationMs: 700, repeats: 3, startHz: 800, endHz: 2600 })
    : await playChirp({ durationMs: 350, repeats: 1, startHz: 900, endHz: 1800 });
  return { ...chirp, detail: `Alarm (${sound}): ${chirp.detail}` };
}
