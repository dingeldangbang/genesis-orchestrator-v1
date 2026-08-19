/**
 * Fleet-Panel – Token-Anbindung, Plug-and-Play-Mesh, „Mach kein Auge".
 *
 * Alle Funktionen arbeiten mit realen Eingaben (QR-/CSV-Payloads,
 * Operator-Messwerte, Mesh-Nachrichten) – es werden keine Geräte,
 * Scans oder Messwerte erfunden. Native-only-Zugriffe melden die echte
 * Anforderung (com.uhal.hardware).
 */
import { useMemo, useState } from 'react';
import { fleetMesh } from '../lib/fleet/meshSingleton';
import {
  SpyGuardStore,
  advertisingIntervalMs,
  classifyNetworkDevice,
  evaluateMagneticField,
  fuseSpyEvidence,
  hasSuspiciousPattern,
  isTokenMoving,
  parseTokenAdvertising,
  parseTokenCsv,
  parseTokenQr,
  strategyProfile,
} from '../lib/fleet';
import type { MeshMessage, SpyVerdict, TokenQrPayload, TransportStrategy } from '../lib/fleet';

type Tab = 'tokens' | 'mesh' | 'security';

const TOKENS_KEY = 'uhal.fleet.tokens';

function loadTokens(): TokenQrPayload[] {
  try {
    return JSON.parse(localStorage.getItem(TOKENS_KEY) ?? '[]');
  } catch {
    return [];
  }
}

function saveTokens(tokens: TokenQrPayload[]): void {
  localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
}

export default function FleetPanel({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('tokens');
  const [message, setMessage] = useState<string | null>(null);

  // ── Tokens ──
  const [tokens, setTokens] = useState<TokenQrPayload[]>(() => loadTokens());
  const [qrInput, setQrInput] = useState('');
  const [csvInput, setCsvInput] = useState('');
  const [payloadInput, setPayloadInput] = useState('');
  const [advertBytes, setAdvertBytes] = useState('');

  const mesh = fleetMesh;
  const [meshVersion, setMeshVersion] = useState(0);
  const [strategy, setStrategy] = useState<TransportStrategy>('balanced');
  const [broadcastText, setBroadcastText] = useState('');
  const [peerId, setPeerId] = useState('');
  const [incoming, setIncoming] = useState<MeshMessage[]>([]);

  const spyStore = useMemo(() => new SpyGuardStore(), []);
  const [networkNames, setNetworkNames] = useState('');
  const [magValue, setMagValue] = useState('');
  const [irSighted, setIrSighted] = useState(false);
  const [lensFound, setLensFound] = useState(false);
  const [verdict, setVerdict] = useState<SpyVerdict | null>(null);
  const [sweepIds, setSweepIds] = useState<Array<{ id: string; status: string; suspicious: boolean }>>([]);
  const [spyVersion, setSpyVersion] = useState(0);

  function addToken(payload: TokenQrPayload) {
    setTokens((prev) => {
      const next = [...prev.filter((t) => t.token_id !== payload.token_id), payload];
      saveTokens(next);
      return next;
    });
  }

  function scanQr() {
    setMessage(null);
    try {
      const payload = parseTokenQr(qrInput);
      addToken(payload);
      mesh.receiveJoin({ id: payload.mac, name: payload.name });
      setMeshVersion((v) => v + 1);
      setMessage(`✅ Token ${payload.token_id} angebunden (${payload.name}, MAC ${payload.mac}).`);
      setQrInput('');
    } catch (e) {
      setMessage(`❌ QR-Integration: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  function bulkImport() {
    setMessage(null);
    const result = parseTokenCsv(csvInput);
    for (const t of result.tokens) addToken(t);
    if (result.errors.length > 0) {
      setMessage(
        `⚠️ ${result.tokens.length} Token importiert, ${result.errors.length} fehlerhafte Zeile(n): ` +
          result.errors.slice(0, 3).map((e) => `Z${e.line}: ${e.error}`).join(' · '),
      );
    } else {
      setMessage(`✅ ${result.tokens.length} Token per Bulk-Import angebunden.`);
    }
    setCsvInput('');
  }

  function parseAdvert() {
    setMessage(null);
    try {
      const bytes = payloadInput
        .split(/[\s,]+/)
        .filter((s) => s.length > 0)
        .map((s) => parseInt(s, 16));
      if (bytes.some((b) => Number.isNaN(b))) throw new Error('Nur Hex-Bytes erlaubt (z. B. 59 00 00 10 ...)');
      const adv = parseTokenAdvertising(bytes);
      const moving = isTokenMoving(adv);
      const interval = advertisingIntervalMs(moving, false);
      setMessage(
        `✅ Advertising dekoriert: Beschleunigung (${adv.accelX.toFixed(2)}, ${adv.accelY.toFixed(2)}, ${adv.accelZ.toFixed(2)}) g · ` +
          `Batterie ${adv.batteryPercent} % · ${moving ? 'bewegt' : 'ruhig'} → Intervall ${interval} ms`,
      );
      setAdvertBytes(JSON.stringify(adv));
    } catch (e) {
      setMessage(`❌ Advertising-Payload: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  function sendBroadcast() {
    if (!broadcastText.trim()) return;
    const msg = mesh.createMessage(broadcastText.trim(), null);
    setIncoming((prev) => [...prev, msg]);
    setBroadcastText('');
    setMeshVersion((v) => v + 1);
    setMessage(`✅ Broadcast „${msg.id}" erzeugt (TTL ${Math.round(mesh.config.messageTtlMs / 3600000)} h).`);
  }

  function simulateJoin() {
    if (!peerId.trim()) return;
    mesh.receiveJoin({ id: peerId.trim(), name: `Knoten ${peerId.trim()}` });
    const delivered = mesh.deliverPending(peerId.trim());
    setPeerId('');
    setMeshVersion((v) => v + 1);
    setMessage(
      delivered.length > 0
        ? `✅ Knoten „${peerId}" beigetreten – ${delivered.length} wartende Nachricht(en) zugestellt (Store-and-Forward).`
        : `✅ Knoten „${peerId}" beigetreten (JOIN_ME).`,
    );
  }

  function runSweep() {
    setMessage(null);
    const names = networkNames
      .split(/\n|,/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const whitelist = spyStore.getWhitelist();
    const blacklist = spyStore.getBlacklist();
    let suspiciousCount = 0;
    const ids = names.map((name) => {
      const status = classifyNetworkDevice(name, whitelist, blacklist);
      const suspicious = status === 'blacklisted' || (status === 'unknown' && hasSuspiciousPattern(name));
      if (suspicious) suspiciousCount++;
      return { id: name, status, suspicious };
    });
    setSweepIds(ids);

    const mag = Number(magValue.replace(',', '.'));
    const magOk = Number.isFinite(mag) && magValue.trim() !== '';
    const magEval = magOk ? evaluateMagneticField(mag) : null;
    const v = fuseSpyEvidence({
      suspiciousNetworkCount: suspiciousCount,
      magneticAnomaly: magEval?.anomaly ?? false,
      magneticMagnitudeUt: magOk ? mag : undefined,
      irSighted,
      lensReflection: lensFound,
    });
    setVerdict(v);
    spyStore.audit(
      'sweep',
      `Sweep: ${names.length} Geräte geprüft, ${suspiciousCount} verdächtig, Score ${v.score} (${v.level})`,
    );
    setSpyVersion((x) => x + 1);
    setMessage(`🛡️ Sweep abgeschlossen – Bedrohungsstufe: ${v.level.toUpperCase()} (Score ${(v.score * 100).toFixed(0)} %).`);
  }

  const nodes = mesh.listNodes();
  void meshVersion;
  void spyVersion;
  const audit = spyStore.listAudit().slice(0, 8);

  const inputCls =
    'bg-[#020617]/80 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:ring-1 focus:ring-teal-400/60 w-full';
  const labelCls = 'text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-1 block';
  const btnCls =
    'px-3 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-br from-teal-600 to-cyan-700 text-white hover:brightness-110 transition disabled:opacity-50';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 md:p-6">
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl bg-gradient-to-b from-[#031418] to-[#020617] ring-1 ring-teal-400/20 shadow-2xl shadow-teal-950/50 p-5 md:p-7 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              🛰️ Flotte & Sicherheit
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-teal-900/60 text-teal-200 border border-teal-700/40">
                Token · Mesh · „Mach kein Auge"
              </span>
            </h2>
            <p className="text-[11px] font-mono text-slate-400 mt-1">
              Reale Eingaben – keine erfundenen Geräte oder Messwerte. Native-Zugriffe: com.uhal.hardware.
            </p>
          </div>
          <button onClick={onClose} aria-label="Schließen" className="px-3 py-1.5 rounded-full text-xs font-bold bg-white/10 text-slate-200 hover:bg-white/20 transition">✕</button>
        </div>

        <div className="flex gap-2 flex-wrap">
          {([
            ['tokens', '📡 Token-Anbindung'],
            ['mesh', '🔗 Plug-and-Play-Mesh'],
            ['security', '🛡️ Mach kein Auge'],
          ] as Array<[Tab, string]>).map(([t, label]) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3.5 py-2 rounded-full text-xs font-extrabold ring-1 transition ${
                tab === t
                  ? 'bg-gradient-to-br from-teal-600 to-cyan-700 text-white ring-teal-300/50 shadow-lg'
                  : 'bg-white/5 text-slate-300 ring-white/10 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {message && (
          <div className="rounded-xl border border-teal-700/40 bg-teal-950/40 p-3 text-xs text-teal-100 font-mono">{message}</div>
        )}

        {/* ── TOKENS ── */}
        {tab === 'tokens' && (
          <div className="grid md:grid-cols-2 gap-4">
            <div className="glass-card p-4 space-y-3">
              <div className="text-xs font-black text-white">📷 QR-Code-Anbindung (zeitlich begrenzt)</div>
              <div>
                <span className={labelCls}>QR-Payload (JSON)</span>
                <textarea className={`${inputCls} h-24`} value={qrInput} onChange={(e) => setQrInput(e.target.value)}
                  placeholder='{"token_id":"TKN-001","mac":"AA:BB:CC:DD:EE:01","name":"AURA-Token-001","pairing_code":"123456","company_id":"0059"}' />
              </div>
              <button className={btnCls} onClick={scanQr} disabled={!qrInput.trim()}>Token anbinden</button>

              <div className="pt-2 border-t border-white/10">
                <span className={labelCls}>Advertising-Payload (Hex-Bytes, inkl. Company ID 59 00)</span>
                <input className={inputCls} value={payloadInput} onChange={(e) => setPayloadInput(e.target.value)} placeholder="59 00 00 10 00 20 00 30 57" />
                <button className={`${btnCls} mt-2`} onClick={parseAdvert} disabled={!payloadInput.trim()}>Payload dekodieren (IMU + Batterie)</button>
                {advertBytes && (
                  <div className="mt-2 text-[10px] font-mono text-teal-200 bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-1.5 break-all">
                    {advertBytes}
                  </div>
                )}
              </div>
            </div>

            <div className="glass-card p-4 space-y-3">
              <div className="text-xs font-black text-white">📂 Bulk-Import (CSV)</div>
              <div>
                <span className={labelCls}>token_id,mac,name,pairing_code</span>
                <textarea className={`${inputCls} h-24`} value={csvInput} onChange={(e) => setCsvInput(e.target.value)}
                  placeholder={'token_id,mac,name,pairing_code\nTKN-002,AA:BB:CC:DD:EE:02,AURA-Token-002,654321'} />
              </div>
              <button className={btnCls} onClick={bulkImport} disabled={!csvInput.trim()}>Importieren</button>

              <div className="pt-2 border-t border-white/10">
                <div className="text-xs font-black text-white mb-2">✅ Angebundene Token ({tokens.length})</div>
                {tokens.length === 0 ? (
                  <p className="text-[11px] font-mono text-slate-500">Noch keine Token angebunden (QR oder CSV).</p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {tokens.map((t) => (
                      <div key={t.token_id} className="flex items-center gap-2 text-[11px] font-mono bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-1.5">
                        <span className="text-teal-200 font-bold">{t.token_id}</span>
                        <span className="text-slate-400">{t.mac}</span>
                        <span className="text-slate-500">{t.name}</span>
                        <button
                          className="ml-auto text-rose-300 hover:text-rose-200"
                          onClick={() => {
                            const next = tokens.filter((x) => x.token_id !== t.token_id);
                            setTokens(next);
                            saveTokens(next);
                          }}
                        >✕</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── MESH ── */}
        {tab === 'mesh' && (
          <div className="grid md:grid-cols-2 gap-4">
            <div className="glass-card p-4 space-y-3">
              <div className="text-xs font-black text-white">🔗 Mesh-Knoten ({nodes.length})</div>
              <div className="flex gap-2">
                <input className={inputCls} value={peerId} onChange={(e) => setPeerId(e.target.value)} placeholder="Knoten-ID (JOIN_ME)" />
                <button className={btnCls} onClick={simulateJoin}>Beitritt</button>
              </div>
              {nodes.length === 0 ? (
                <p className="text-[11px] font-mono text-slate-500">Noch keine Knoten – JOIN_ME-Beitritt oben starten.</p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {nodes.map((n) => (
                    <div key={n.id} className="flex items-center gap-2 text-[11px] font-mono bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-1.5">
                      <span className={`w-2 h-2 rounded-full ${n.online ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                      <span className="text-slate-200 font-bold">{n.name}</span>
                      <span className="text-slate-500">Hops {n.hops}</span>
                      <span className="text-slate-600 ml-auto">{new Date(n.lastSeen).toLocaleTimeString()}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="pt-2 border-t border-white/10">
                <span className={labelCls}>Transport-Strategie (batterieoptimiert)</span>
                <select className={inputCls} value={strategy} onChange={(e) => setStrategy(e.target.value as TransportStrategy)}>
                  <option value="low_power">Low Power (nur BLE)</option>
                  <option value="balanced">Balanced (BLE + Wi-Fi Aware)</option>
                  <option value="max_performance">Max Performance</option>
                  <option value="emergency">Emergency</option>
                </select>
                <p className="text-[10px] font-mono text-slate-500 mt-1">
                  Profil: Scan {strategyProfile(strategy).scanIntervalMs} ms · Advertise {strategyProfile(strategy).advertiseIntervalMs} ms · Verbrauch {strategyProfile(strategy).batteryDrain}
                </p>
              </div>
            </div>

            <div className="glass-card p-4 space-y-3">
              <div className="text-xs font-black text-white">✉️ Nachrichten (Flood-Fill, TTL {Math.round(mesh.config.messageTtlMs / 3600000)} h, max. {mesh.config.maxHops} Hops)</div>
              <div className="flex gap-2">
                <input className={inputCls} value={broadcastText} onChange={(e) => setBroadcastText(e.target.value)} placeholder="Broadcast-Payload" />
                <button className={btnCls} onClick={sendBroadcast}>Senden</button>
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                Wartend (Store-and-Forward): <b className="text-teal-200">{mesh.pendingCount()}</b>
              </div>
              {incoming.length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {incoming.slice(-8).reverse().map((m) => (
                    <div key={m.id} className="text-[10px] font-mono bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-1.5">
                      <span className="text-teal-200">{m.id}</span> · {m.sender} → {m.recipient ?? 'alle'} · „{m.payload}" · Hops {m.hops}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── SECURITY ── */}
        {tab === 'security' && (
          <div className="grid md:grid-cols-2 gap-4">
            <div className="glass-card p-4 space-y-3">
              <div className="text-xs font-black text-white">🔎 Sicherheits-Sweep (Eingaben erforderlich)</div>
              <div>
                <span className={labelCls}>Gefundene Netzwerkgeräte (SSID/MAC, eine pro Zeile)</span>
                <textarea className={`${inputCls} h-20`} value={networkNames} onChange={(e) => setNetworkNames(e.target.value)} placeholder={'UHAL-Workshop\nIP-CAM-Flur\nAA:BB:CC:11:22:33'} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className={labelCls}>Magnetfeld (µT)</span>
                  <input className={inputCls} value={magValue} onChange={(e) => setMagValue(e.target.value)} placeholder="z. B. 32.5" />
                </div>
                <div className="flex flex-col justify-end gap-1">
                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                    <input type="checkbox" checked={irSighted} onChange={(e) => setIrSighted(e.target.checked)} className="accent-rose-500" /> IR-Licht gesichtet
                  </label>
                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                    <input type="checkbox" checked={lensFound} onChange={(e) => setLensFound(e.target.checked)} className="accent-rose-500" /> Linsenreflexion gefunden
                  </label>
                </div>
              </div>
              <button className={`${btnCls} w-full`} onClick={runSweep}>🛡️ Sweep ausführen (Multi-Sensor-Fusion)</button>
              <p className="text-[10px] font-mono text-slate-500">
                Aktive Unterbindung (Deauth/Flooding) ist genehmigungspflichtig und wird nicht automatisiert – nur Erkennung, Alarm und Beweissicherung.
              </p>
            </div>

            <div className="glass-card p-4 space-y-3">
              <div className="text-xs font-black text-white">📋 Ergebnis & Beweissicherung</div>
              {verdict ? (
                <div className="space-y-2">
                  <div className={`text-xs font-black ${verdict.level === 'kritisch' || verdict.level === 'hoch' ? 'text-rose-300' : verdict.level === 'mittel' ? 'text-amber-200' : 'text-emerald-200'}`}>
                    Stufe: {verdict.level.toUpperCase()} · Score {(verdict.score * 100).toFixed(0)} %
                  </div>
                  {verdict.details.map((d, i) => (
                    <div key={i} className="text-[11px] font-mono text-slate-300">· {d}</div>
                  ))}
                  <div className="text-[11px] font-mono text-teal-200">
                    {verdict.recommendedActions.map((a, i) => (
                      <div key={i}>→ {a}</div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-[11px] font-mono text-slate-500">Noch kein Sweep durchgeführt.</p>
              )}

              {sweepIds.length > 0 && (
                <div className="space-y-1.5 max-h-32 overflow-y-auto">
                  {sweepIds.map((s) => (
                    <div key={s.id} className="flex items-center gap-2 text-[11px] font-mono bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-1.5">
                      <span className={s.suspicious ? 'text-rose-300' : s.status === 'whitelisted' ? 'text-emerald-200' : 'text-slate-300'}>
                        {s.suspicious ? '⚠' : s.status === 'whitelisted' ? '✔' : '?'} {s.id}
                      </span>
                      <span className="ml-auto flex gap-2">
                        <button className="text-emerald-300 hover:text-emerald-200" onClick={() => { spyStore.addToWhitelist(s.id); setSpyVersion((v) => v + 1); }}>bekannt</button>
                        <button className="text-rose-300 hover:text-rose-200" onClick={() => { spyStore.addToBlacklist(s.id); setSpyVersion((v) => v + 1); }}>verdächtig</button>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {audit.length > 0 && (
                <div className="pt-2 border-t border-white/10">
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-1">Audit</div>
                  {audit.map((a, i) => (
                    <div key={i} className="text-[10px] font-mono text-slate-400">
                      {new Date(a.time).toLocaleTimeString()} · <b className="text-teal-200">{a.event}</b> · {a.detail}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="text-[10px] font-mono text-slate-600">
          Flotte: QR-Anbindung (TTL) · Bulk-CSV · Advertising-Parser (0x0059) · Mesh (JOIN_ME, Flood-Fill, Store-and-Forward) · Spionage-Erkennung (Netzwerk+Magnet+IR/Linse, Fusion)
        </div>
      </div>
    </div>
  );
}
