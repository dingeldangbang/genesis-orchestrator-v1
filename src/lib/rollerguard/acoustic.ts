/**
 * RollerGuard Pro – Akustische Ortung (Chirp-Detektion).
 *
 * Echte Frequenzanalyse über WebAudio (getUserMedia + AnalyserNode-FFT):
 * erkennt, ob ein Zielfrequenz-Chirp (Hupe/Summer des Geräts) hörbar ist.
 * Ohne Mikrofon-Berechtigung wird ehrlich gemeldet, dass nicht gehört
 * werden kann — keine erfundenen Messwerte.
 */

export interface AcousticResult {
  ok: boolean;
  /** Stärkste erkannte Frequenz (Hz) */
  peakHz?: number;
  /** Relative Amplitude (0..1) */
  level?: number;
  /** true, wenn die Zielfrequenz (±Toleranz) erkannt wurde */
  targetDetected?: boolean;
  detail: string;
}

/**
 * Hört für durationMs zu und analysiert das Spektrum (FFT).
 * targetHz: optionale Zielfrequenz (Chirp des Geräts), toleranceHz: Band.
 */
export async function listenForChirp(
  durationMs = 3000,
  targetHz?: number,
  toleranceHz = 80,
): Promise<AcousticResult> {
  const nav: any = typeof navigator !== 'undefined' ? navigator : {};
  const win: any = typeof window !== 'undefined' ? window : {};
  const Ctx = win.AudioContext || win.webkitAudioContext;

  if (!nav.mediaDevices || typeof nav.mediaDevices.getUserMedia !== 'function') {
    return { ok: false, detail: 'Mikrofon-Zugriff in dieser Laufzeit nicht verfügbar' };
  }
  if (!Ctx) {
    return { ok: false, detail: 'AudioContext nicht verfügbar' };
  }

  let stream: MediaStream | null = null;
  try {
    const activeStream: MediaStream = await nav.mediaDevices.getUserMedia({ audio: true });
    stream = activeStream;
    const ctx = new Ctx();
    const source = ctx.createMediaStreamSource(activeStream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);

    const bins = new Uint8Array(analyser.frequencyBinCount);
    const sampleRate = ctx.sampleRate;
    const hzPerBin = sampleRate / analyser.fftSize;

    let bestPeakHz = 0;
    let bestLevel = 0;
    let targetDetected = false;

    const start = Date.now();
    while (Date.now() - start < durationMs) {
      analyser.getByteFrequencyData(bins);
      let peakBin = 0;
      let peakVal = 0;
      // Frequenzen unter 100 Hz ignorieren (Netzbrummen)
      const minBin = Math.max(1, Math.floor(100 / hzPerBin));
      for (let i = minBin; i < bins.length; i++) {
        if (bins[i] > peakVal) {
          peakVal = bins[i];
          peakBin = i;
        }
      }
      const peakHz = peakBin * hzPerBin;
      const level = peakVal / 255;
      if (level > bestLevel) {
        bestLevel = level;
        bestPeakHz = peakHz;
      }
      if (targetHz !== undefined && Math.abs(peakHz - targetHz) <= toleranceHz && level > 0.2) {
        targetDetected = true;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    await ctx.close();
    activeStream.getTracks().forEach((t) => t.stop());

    return {
      ok: true,
      peakHz: Math.round(bestPeakHz),
      level: Number(bestLevel.toFixed(3)),
      targetDetected: targetHz !== undefined ? targetDetected : undefined,
      detail:
        bestLevel < 0.05
          ? 'Kein relevantes Signal gehört (Umgebung leise)'
          : `Dominante Frequenz ${Math.round(bestPeakHz)} Hz (Pegel ${(bestLevel * 100).toFixed(0)} %)`,
    };
  } catch (e) {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
    const msg = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      detail: msg.includes('Permission') || msg.includes('NotAllowed')
        ? 'Mikrofon-Berechtigung verweigert – akustische Ortung nicht möglich'
        : `Mikrofon-Fehler: ${msg}`,
    };
  }
}

/**
 * Spielt einen Chirp ab und lauscht gleichzeitig auf das Echo/die Antwort
 * des Geräts (Hupe/Summer). Kombination aus Senden (Aktion) und Hören.
 */
export async function chirpAndListen(
  playChirpFn: () => Promise<{ success: boolean; detail: string }>,
  targetHz = 1200,
): Promise<{ played: boolean; listen: AcousticResult }> {
  const played = await playChirpFn();
  // Kurz warten, damit das Gerät reagieren kann
  await new Promise((r) => setTimeout(r, 400));
  const listen = await listenForChirp(2500, targetHz);
  return { played: played.success, listen };
}
