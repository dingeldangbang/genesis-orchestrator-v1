/**
 * Regelwerk-Zugangs-Gate (vollflächig, vor der App).
 *
 * Das EDM-Gerät (Honeywell CT45P-X0N) ist in der Benutzung stark
 * reglementiert: Nutzung nur auf dem Betriebsgelände, keine einfache
 * Benutzbarkeit durch Dritte — EDM-Bindung + Kenntnisnachweis sind
 * Voraussetzung. Alle Prüfungen sind real (Geolocation, BLE-Pairing,
 * Laufzeit-Kennung, echte Testauswertung), fail-closed.
 */
import { useMemo, useState } from 'react';
import {
  Gatekeeper,
  KNOWLEDGE_QUESTIONS,
  bindByBlePairing,
  bindByDeviceCode,
  evaluateAnswers,
  getCurrentPosition,
  issueCertificate,
} from '../lib/regulation';
import type { AccessDecision } from '../lib/regulation';

export default function RegulationGate({
  onGranted,
}: {
  onGranted: () => void;
}) {
  const gate = useMemo(() => new Gatekeeper(), []);
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);

  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState<AccessDecision | null>(null);

  // Gelände-Konfiguration
  const premises = gate.getPremises();
  const [premName, setPremName] = useState('Werkstatt Oldenburg');
  const [premLat, setPremLat] = useState('');
  const [premLng, setPremLng] = useState('');
  const [premRadius, setPremRadius] = useState('150');

  // EDM-Bindung
  const binding = gate.getBinding();
  const [deviceCode, setDeviceCode] = useState('');

  // Kenntnisnachweis
  const certificate = gate.getCertificate();
  const [quizOpen, setQuizOpen] = useState(false);
  const [answers, setAnswers] = useState<number[]>(Array(KNOWLEDGE_QUESTIONS.length).fill(-1));

  void version;
  const audit = gate.listAudit().slice(-6).reverse();

  async function takeCenterFromGps() {
    setBusy(true);
    setMessage(null);
    try {
      const fix = await getCurrentPosition();
      setPremLat(fix.lat.toFixed(6));
      setPremLng(fix.lng.toFixed(6));
      setMessage(`✅ Aktuelle Position als Geländezentrum übernommen (±${Math.round(fix.accuracyM)} m).`);
    } catch (e) {
      setMessage(`❌ Standort nicht verfügbar: ${e instanceof Error ? e.message : String(e)} – Koordinaten manuell eintragen.`);
    } finally {
      setBusy(false);
    }
  }

  async function savePremises() {
    setBusy(true);
    setMessage(null);
    try {
      const lat = Number(premLat.replace(',', '.'));
      const lng = Number(premLng.replace(',', '.'));
      const radiusM = Number(premRadius.replace(',', '.'));
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('Breite/Länge müssen Zahlen sein.');
      await gate.configurePremises({ name: premName, lat, lng, radiusM, configuredBy: 'admin' });
      setMessage('✅ Betriebsgelände konfiguriert und persistiert.');
      refresh();
    } catch (e) {
      setMessage(`❌ ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function bindDevice(method: 'device-code' | 'ble-pairing') {
    setBusy(true);
    setMessage(null);
    try {
      const b =
        method === 'device-code'
          ? await bindByDeviceCode(deviceCode)
          : await bindByBlePairing(deviceCode);
      gate.saveBinding(b);
      setMessage(`✅ EDM-Gerät gebunden (${b.method === 'ble-pairing' ? 'BLE-Pairing' : 'Gerätecode'}) – Bindung ${b.bindingId.slice(0, 12)}…`);
      refresh();
    } catch (e) {
      setMessage(`❌ Bindung fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  function submitQuiz() {
    setMessage(null);
    if (answers.some((a) => a < 0)) {
      setMessage('❌ Bitte alle Fragen beantworten.');
      return;
    }
    const attempt = evaluateAnswers(answers);
    if (!attempt.passed) {
      setMessage(`❌ Kenntnisnachweis nicht bestanden: ${Math.round(attempt.score * 100)} % (erforderlich: 80 %). Erneut versuchen.`);
      setAnswers(Array(KNOWLEDGE_QUESTIONS.length).fill(-1));
      refresh();
      return;
    }
    void issueCertificate(attempt).then((cert) => {
      gate.saveCertificate(cert);
      setMessage(`✅ Kenntnisnachweis bestanden (${Math.round(cert.score * 100)} %) – Zertifikat ${cert.checksum} gültig bis ${new Date(cert.expiresAt).toLocaleDateString()}.`);
      setQuizOpen(false);
      refresh();
    });
  }

  async function runFullCheck() {
    setBusy(true);
    setMessage(null);
    try {
      const d = await gate.fullCheck();
      setDecision(d);
      if (d.granted) {
        setMessage('✅ Zugang freigeschaltet – alle Betriebsregeln erfüllt.');
        setTimeout(() => onGranted(), 900);
      } else {
        setMessage(`❌ Zugang verweigert: ${d.missing[0] ?? 'Voraussetzungen nicht erfüllt.'}`);
      }
      refresh();
    } finally {
      setBusy(false);
    }
  }

  const inputCls =
    'bg-[#020617]/80 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:ring-1 focus:ring-amber-400/60 w-full';
  const labelCls = 'text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-1 block';
  const btnCls =
    'min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-br from-amber-600 to-orange-700 text-white shadow-lg hover:brightness-110 transition disabled:opacity-50';

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-[#120c02] via-[#0a0704] to-[#020617] text-slate-200 flex items-start justify-center p-4 md:p-8">
      <div className="w-full max-w-3xl space-y-5">
        {/* Kopf */}
        <div className="glass-card p-6 text-center space-y-2">
          <div className="text-4xl">🔐</div>
          <h1 className="text-xl font-black text-white">Reglementierter Zugang – EDM-Gerät</h1>
          <p className="text-xs font-mono text-slate-400 leading-relaxed max-w-xl mx-auto">
            Honeywell CT45P-X0N · Die Benutzung ist auf das <b className="text-amber-200">Betriebsgelände</b> beschränkt –
            eine Nutzung darüber hinaus ist nicht möglich. Keine einfache Benutzbarkeit durch Dritte:
            <b className="text-amber-200"> EDM-Gerätebindung</b> und <b className="text-amber-200">Kenntnisnachweis</b> sind erforderlich.
          </p>
        </div>

        {message && (
          <div className="rounded-xl border border-amber-700/40 bg-amber-950/40 p-3 text-xs text-amber-100 font-mono">
            {message}
          </div>
        )}

        {/* Schritt 1: Betriebsgelände */}
        <div className="glass-card p-5">
          <h2 className="text-sm font-black text-white mb-3">1️⃣ Betriebsgelände (Geofence)</h2>
          {premises ? (
            <div className="text-xs font-mono text-slate-300 space-y-1">
              <div>✅ Konfiguriert: <b className="text-amber-200">{premises.name}</b> · Zentrum {premises.center.lat.toFixed(5)}, {premises.center.lng.toFixed(5)} · Radius {premises.radiusM} m</div>
              <div className="text-slate-500">Eingerichtet am {new Date(premises.configuredAt).toLocaleString()} von {premises.configuredBy}</div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <div><span className={labelCls}>Name</span><input className={inputCls} value={premName} onChange={(e) => setPremName(e.target.value)} /></div>
                <div><span className={labelCls}>Breite (Lat)</span><input className={inputCls} value={premLat} onChange={(e) => setPremLat(e.target.value)} placeholder="z. B. 53.1435" /></div>
                <div><span className={labelCls}>Länge (Lng)</span><input className={inputCls} value={premLng} onChange={(e) => setPremLng(e.target.value)} placeholder="z. B. 8.2146" /></div>
                <div><span className={labelCls}>Radius (m)</span><input className={inputCls} value={premRadius} onChange={(e) => setPremRadius(e.target.value)} /></div>
              </div>
              <div className="flex gap-2">
                <button className={btnCls} disabled={busy} onClick={() => void takeCenterFromGps()}>📍 Aktuelle Position als Zentrum</button>
                <button className={btnCls} disabled={busy} onClick={() => void savePremises()}>Gelände speichern</button>
              </div>
            </div>
          )}
        </div>

        {/* Schritt 2: EDM-Bindung */}
        <div className="glass-card p-5">
          <h2 className="text-sm font-black text-white mb-3">2️⃣ EDM-Gerät binden (Drittnutzung ausgeschlossen)</h2>
          {binding ? (
            <div className="text-xs font-mono text-slate-300 space-y-1">
              <div>✅ Gebunden: <b className="text-amber-200">{binding.deviceCode}</b> · Methode: {binding.method} · seit {new Date(binding.boundAt).toLocaleString()}</div>
              <div className="text-slate-500">Bindung {binding.bindingId.slice(0, 16)}… (SHA-256, anonymisiert)</div>
              <button
                className="mt-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 text-slate-300 hover:bg-white/20 transition"
                onClick={() => { gate.unbind(); setMessage('EDM-Bindung entfernt.'); refresh(); }}
              >
                Bindung lösen
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div><span className={labelCls}>Werks-Gerätecode (Seriennummer CT45P)</span>
                <input className={inputCls} value={deviceCode} onChange={(e) => setDeviceCode(e.target.value)} placeholder="z. B. CT45P-X0N-2026-0042" /></div>
              <div className="flex flex-wrap gap-2">
                <button className={btnCls} disabled={busy || deviceCode.trim().length < 4} onClick={() => void bindDevice('device-code')}>
                  🔗 Mit Gerätecode binden
                </button>
                <button className={btnCls} disabled={busy} onClick={() => void bindDevice('ble-pairing')}>
                  📡 Per BLE-Pairing binden
                </button>
              </div>
              <p className="text-[10px] font-mono text-slate-500">
                Ohne gebundenes EDM-Gerät ist das Programm nicht nutzbar. Die Bindung verknüpft Gerätecode mit der echten Laufzeit-Kennung (SHA-256).
              </p>
            </div>
          )}
        </div>

        {/* Schritt 3: Kenntnisnachweis */}
        <div className="glass-card p-5">
          <h2 className="text-sm font-black text-white mb-3">3️⃣ Kenntnisnachweis (Einweisung)</h2>
          {certificate ? (
            <div className="text-xs font-mono text-slate-300 space-y-1">
              <div>✅ Bestanden am {new Date(certificate.passedAt).toLocaleString()} mit {Math.round(certificate.score * 100)} % · gültig bis {new Date(certificate.expiresAt).toLocaleDateString()}</div>
              <div className="text-slate-500">Zertifikat {certificate.checksum} (SHA-256)</div>
              <button
                className="mt-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 text-slate-300 hover:bg-white/20 transition"
                onClick={() => { setQuizOpen(true); setAnswers(Array(KNOWLEDGE_QUESTIONS.length).fill(-1)); }}
              >
                erneut ablegen
              </button>
            </div>
          ) : (
            <button className={btnCls} onClick={() => setQuizOpen((v) => !v)}>
              {quizOpen ? 'Test schließen' : '📝 Kenntnisnachweis beginnen (8 Fragen, ≥ 80 %)'}
            </button>
          )}

          {quizOpen && (
            <div className="mt-4 space-y-4">
              {KNOWLEDGE_QUESTIONS.map((q, qi) => (
                <div key={q.id} className="bg-[#020617]/60 border border-white/5 rounded-xl p-3">
                  <div className="text-xs font-bold text-white mb-2">{qi + 1}. {q.question}</div>
                  <div className="space-y-1.5">
                    {q.options.map((opt, oi) => (
                      <label key={oi} className="flex items-start gap-2 text-[11px] text-slate-300 cursor-pointer">
                        <input
                          type="radio"
                          name={q.id}
                          checked={answers[qi] === oi}
                          onChange={() => setAnswers((prev) => prev.map((a, i) => (i === qi ? oi : a)))}
                          className="accent-amber-500 mt-0.5"
                        />
                        {opt}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <button className={`${btnCls} w-full`} onClick={submitQuiz}>✔ Auswerten</button>
            </div>
          )}
        </div>

        {/* Schritt 4: Zugangsprüfung */}
        <div className="glass-card p-5">
          <h2 className="text-sm font-black text-white mb-3">4️⃣ Zugang prüfen (Gelände + Gerät + Kenntnis)</h2>
          <button className={`${btnCls} w-full py-3`} disabled={busy} onClick={() => void runFullCheck()}>
            {busy ? '⏳ Prüfung läuft (echte Standort-/Geräteprüfung)…' : '🔓 Vollprüfung durchführen'}
          </button>
          {decision && (
            <div className="mt-3 text-[11px] font-mono space-y-1">
              {decision.reasons.map((r, i) => (
                <div key={`r${i}`} className="text-emerald-200">✔ {r}</div>
              ))}
              {decision.missing.map((m, i) => (
                <div key={`m${i}`} className="text-rose-200">✘ {m}</div>
              ))}
              {decision.lockedOutUntil && (
                <div className="text-rose-300 font-bold">⛔ Lockout bis {new Date(decision.lockedOutUntil).toLocaleTimeString()} (nach 5 Fehlversuchen, 15 Minuten)</div>
              )}
            </div>
          )}
        </div>

        {/* Audit */}
        <div className="glass-card p-5">
          <h2 className="text-sm font-black text-white mb-2">🧾 Zugangs-Audit (persistiert)</h2>
          {audit.length === 0 ? (
            <p className="text-[11px] font-mono text-slate-500">Noch keine Zugangs-Ereignisse.</p>
          ) : (
            <div className="space-y-1">
              {audit.map((a, i) => (
                <div key={i} className="text-[10px] font-mono text-slate-300">
                  {new Date(a.time).toLocaleTimeString()} · <b className={a.granted ? 'text-emerald-200' : 'text-rose-200'}>{a.event}</b> · {a.detail}
                </div>
              ))}
            </div>
          )}
        </div>

        <p className="text-center text-[10px] font-mono text-slate-600">
          Fail-closed-Prinzip: ohne gültigen Standort-, Geräte- und Kenntnisnachweis bleibt das Programm gesperrt.
        </p>
      </div>
    </div>
  );
}
