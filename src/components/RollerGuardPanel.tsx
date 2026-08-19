/**
 * RollerGuard Pro – Panel (Dashboard, Whitelist-Galerie, OSM-Karte,
 * Agent-Konfiguration, Log-Trace).
 *
 * Alle Anzeigen basieren auf echten Suchergebnissen und Quellen-Status;
 * nicht verfügbare Quellen werden mit ihrer echten Anforderung gelistet.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { universalAgent, shouldNotifyDevice, type AgentConfig, type AgentEvent } from '../lib/rollerguard/agent';
import { whitelistStore, DEVICE_ICONS, type WhitelistDevice } from '../lib/rollerguard/whitelist';
import { recursiveLearner } from '../lib/rollerguard/learning';
import { logTrace, type LogEntry } from '../lib/rollerguard/logtrace';
import { detectSourceAvailability, ROLLERGUARD_SOURCES, REQUIREMENT_LABELS } from '../lib/rollerguard/sources';
import type { ComprehensiveSearchResult } from '../lib/rollerguard/search';
import { executeAction, playAlertForDevice, type ActionResult } from '../lib/rollerguard/actions';
import { checkEndpoints, ipGeolocate, macOuiLookup, type EndpointCheck, type IpGeoResult, type OuiResult } from '../lib/rollerguard/endpoints';
import { patternLearner, type TemporalPattern } from '../lib/rollerguard/patterns';
import { checkInLog, readNfcTag, webNfcAvailable } from '../lib/rollerguard/checkin';
import { listenForChirp, type AcousticResult } from '../lib/rollerguard/acoustic';
import { osmTileXY } from '../lib/spatial/geo';

type Tab = 'dashboard' | 'galerie' | 'karte' | 'agent' | 'log' | 'knoten';

/** Welt-Pixel-Koordinaten (Web-Mercator) für OSM-Tiles. */
function worldPixel(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = 256 * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * scale;
  return { x, y };
}

const DEFAULT_CENTER = { lat: 53.1435, lng: 8.2146 }; // Oldenburg

export default function RollerGuardPanel({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [agentRunning, setAgentRunning] = useState(universalAgent.isRunning());
  const [agentConfig, setAgentConfig] = useState<AgentConfig>(universalAgent.getConfig());
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [lastResults, setLastResults] = useState<Record<string, ComprehensiveSearchResult>>({});
  const [devices, setDevices] = useState<WhitelistDevice[]>(whitelistStore.list());
  const [logs, setLogs] = useState<LogEntry[]>(logTrace.list());
  const [learning, setLearning] = useState<Record<string, { attempts: number; successes: number; weight: number; lastUsed: string }>>(recursiveLearner.summary());

  // Galerie-Formular
  const [newName, setNewName] = useState('');
  const [newIcon, setNewIcon] = useState('🛴');
  const [newMac, setNewMac] = useState('');

  // Karten-State
  const [mapCenter, setMapCenter] = useState(DEFAULT_CENTER);
  const [zoom, setZoom] = useState(15);

  const refresh = useCallback(() => {
    setDevices(whitelistStore.list());
    setLogs(logTrace.list());
    setAgentRunning(universalAgent.isRunning());
    setLearning(recursiveLearner.summary());
  }, []);

  useEffect(() => {
    universalAgent.setEventHandler((event) => {
      setEvents((prev) => [event, ...prev].slice(0, 50));
      setLogs(logTrace.list());
      if (event.result) {
        setLastResults((prev) => ({ ...prev, [event.targetId ?? '']: event.result as ComprehensiveSearchResult }));
        if (event.type === 'found' && event.result?.bestLocation?.lat !== undefined) {
          setMapCenter({ lat: event.result.bestLocation.lat as number, lng: event.result.bestLocation.lng as number });
        }
      }
      // Push-Benachrichtigung: individuell pro Gerät (pushEnabled + aktiv),
      // nur bei Funden – keine pauschalen Benachrichtigungen.
      if (event.type === 'found' && event.targetId) {
        const device = whitelistStore.list().find((d) => d.id === event.targetId);
        if (shouldNotifyDevice(device, event.type)) {
          try {
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification('RollerGuard Pro', { body: event.message });
            }
          } catch {
            /* Push nicht verfügbar */
          }
        }
      }
    });
    return () => {
      universalAgent.setEventHandler(() => undefined);
    };
  }, []);

  const toggleAgent = useCallback(async () => {
    if (universalAgent.isRunning()) {
      universalAgent.stop();
    } else {
      // Push-Berechtigung real anfragen (falls API vorhanden)
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
          void Notification.requestPermission();
        }
      } catch {
        /* ignorieren */
      }
      universalAgent.start();
    }
    refresh();
  }, [refresh]);

  const manualSearch = useCallback(async (device: WhitelistDevice) => {
    try {
      const result = await universalAgent.searchDevice(device);
      setLastResults((prev) => ({ ...prev, [device.id]: result }));
      refresh();
    } catch {
      refresh();
    }
  }, [refresh]);

  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // ── Knoten & Muster ──
  const [endpoints, setEndpoints] = useState<EndpointCheck[]>([]);
  const [endpointsBusy, setEndpointsBusy] = useState(false);
  const [ipGeo, setIpGeo] = useState<IpGeoResult | null>(null);
  const [macInput, setMacInput] = useState('');
  const [ouiResult, setOuiResult] = useState<OuiResult | null>(null);
  const [patterns, setPatterns] = useState<TemporalPattern[]>([]);
  const [acoustic, setAcoustic] = useState<AcousticResult | null>(null);
  const [acousticBusy, setAcousticBusy] = useState(false);
  const [checkins, setCheckins] = useState(checkInLog.entries(20));
  const [nfcMsg, setNfcMsg] = useState<string | null>(null);

  const runEndpointCheck = useCallback(async () => {
    setEndpointsBusy(true);
    const checks = await checkEndpoints();
    setEndpoints(checks);
    setEndpointsBusy(false);
  }, []);

  const runIpGeo = useCallback(async () => {
    setIpGeo(null);
    const res = await ipGeolocate();
    setIpGeo(res);
  }, []);

  const runOui = useCallback(async () => {
    setOuiResult(null);
    const res = await macOuiLookup(macInput);
    setOuiResult(res);
  }, [macInput]);

  const refreshPatterns = useCallback(() => {
    setPatterns(patternLearner.devices().map((id) => patternLearner.analyze(id)));
  }, []);

  const runAcoustic = useCallback(async () => {
    setAcousticBusy(true);
    setAcoustic(null);
    const res = await listenForChirp(2500, 1200);
    setAcoustic(res);
    setAcousticBusy(false);
  }, []);

  const runNfcCheck = useCallback(async (type: 'in' | 'out') => {
    setNfcMsg(null);
    if (webNfcAvailable()) {
      const tag = await readNfcTag();
      if (tag.ok && tag.tagId) {
        const entry = type === 'in'
          ? checkInLog.checkIn(tag.tagId, 'Station NFC', 'nfc')
          : checkInLog.checkOut(tag.tagId, 'Station NFC', 'nfc');
        setCheckins(checkInLog.entries(20));
        setNfcMsg(`✅ NFC-Tag ${entry.tagId} ${type === 'in' ? 'eingecheckt' : 'ausgecheckt'}`);
        return;
      }
      setNfcMsg(`ℹ️ ${tag.error ?? 'Kein Tag'} – manuellen Check-In nutzen`);
      return;
    }
    setNfcMsg('ℹ️ WebNFC nicht verfügbar – manuellen Check-In über das Log verwenden');
  }, []);

  const manualCheck = useCallback((type: 'in' | 'out') => {
    checkInLog.checkIn('MANUELL-' + Date.now().toString(36).slice(-4), 'Station Manuell', 'manual');
    setCheckins(checkInLog.entries(20));
    setNfcMsg(`✅ Manueller ${type === 'in' ? 'Check-In' : 'Check-Out'} erfasst`);
  }, []);

  const runAction = useCallback(async (device: WhitelistDevice, type: 'alarm' | 'send_message' | 'motor_off' | 'battery_disconnect') => {
    let result: ActionResult;
    if (type === 'alarm') {
      // Gerätespezifischer Alarm: Alarmton-Einstellung + Vibration (real)
      result = await playAlertForDevice(device);
      patternLearner.record(device.id, true, 'alarm');
    } else {
      result = await executeAction({ deviceId: device.id, type });
    }
    logTrace.log('action', `${device.icon} ${device.shortName}: ${type} → ${result.detail}`, device.id);
    setActionMsg(`${device.shortName}: ${result.detail}`);
    refresh();
  }, [refresh]);

  const availability = useMemo(() => detectSourceAvailability(), []);

  const inputCls =
    'bg-[#020617]/80 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:ring-1 focus:ring-orange-400/60 w-full';
  const labelCls = 'text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-1 block';
  const btnCls =
    'px-3 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-br from-orange-600 to-amber-700 text-white hover:brightness-110 transition disabled:opacity-50';

  // ── Karten-Tiles (echte OSM-Tiles, offline ehrlicher Grid-Fallback) ──
  const centerTile = useMemo(() => osmTileXY(mapCenter.lat, mapCenter.lng, zoom), [mapCenter, zoom]);
  const tiles: Array<{ x: number; y: number; key: string }> = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      tiles.push({ x: centerTile.tileX + dx, y: centerTile.tileY + dy, key: `${zoom}/${centerTile.tileX + dx}/${centerTile.tileY + dy}` });
    }
  }
  const centerWorld = worldPixel(mapCenter.lat, mapCenter.lng, zoom);
  const gridLeft = centerWorld.x - 1.5 * 256;
  const gridTop = centerWorld.y - 1.5 * 256;

  const markers: Array<{ id: string; label: string; lat: number; lng: number }> = [];
  for (const [id, res] of Object.entries(lastResults)) {
    if (res.bestLocation?.lat !== undefined && res.bestLocation?.lng !== undefined) {
      const dev = devices.find((d) => d.id === id);
      markers.push({
        id,
        label: dev ? `${dev.icon} ${dev.shortName}` : id,
        lat: res.bestLocation.lat,
        lng: res.bestLocation.lng,
      });
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 md:p-6">
      <div className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-3xl bg-gradient-to-b from-[#1a1206] to-[#020617] ring-1 ring-orange-400/20 shadow-2xl shadow-orange-950/50 p-5 md:p-7 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              🛴 RollerGuard Pro
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-orange-900/60 text-orange-200 border border-orange-700/40">
                Universelle Ortung · offline-fähig
              </span>
            </h2>
            <p className="text-[11px] font-mono text-slate-400 mt-1">
              Agent: {agentRunning ? '🟢 läuft' : '⚪ gestoppt'} · {devices.filter((d) => d.active).length} aktive Geräte · {events.filter((e) => e.type === 'found').length} Funde
            </p>
          </div>
          <button onClick={onClose} aria-label="Schließen" className="px-3 py-1.5 rounded-full text-xs font-bold bg-white/10 text-slate-200 hover:bg-white/20 transition">✕</button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 flex-wrap">
          {([
            ['dashboard', '📊 Dashboard'],
            ['galerie', '🖼️ Whitelist'],
            ['karte', '🗺️ Karte'],
            ['agent', '🧠 Agent'],
            ['knoten', '🌐 Knoten & Muster'],
            ['log', '📜 Log-Trace'],
          ] as Array<[Tab, string]>).map(([t, label]) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3.5 py-2 rounded-full text-xs font-extrabold ring-1 transition ${
                tab === t
                  ? 'bg-gradient-to-br from-orange-600 to-amber-700 text-white ring-orange-300/50 shadow-lg'
                  : 'bg-white/5 text-slate-300 ring-white/10 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* ── DASHBOARD ── */}
        {tab === 'dashboard' && (
          <div className="grid md:grid-cols-2 gap-4">
            <div className="glass-card p-4 space-y-3">
              <div className="text-xs font-black text-white">Agent-Steuerung</div>
              <button onClick={() => void toggleAgent()} className={`${btnCls} w-full py-2.5`}>
                {agentRunning ? '⏹ Agent stoppen' : '▶ Agent starten'}
              </button>
              <div className="text-[11px] font-mono text-slate-400 space-y-1">
                <div>Intervall: <b className="text-orange-200">{agentConfig.intervalSec}s</b> · Priorität: <b className="text-orange-200">{agentConfig.priority}</b></div>
                <div>Dauer: <b className="text-orange-200">{agentConfig.duration === 'unlimited' ? 'unbegrenzt' : `${agentConfig.duration} min`}</b> · Lernen: <b className="text-orange-200">{agentConfig.learningMode ? 'aktiv' : 'aus'}</b></div>
              </div>
              {devices.length === 0 && (
                <div className="text-[11px] font-mono text-amber-200 bg-amber-950/40 border border-amber-700/40 rounded-lg px-3 py-2">
                  Noch keine Whitelist-Geräte – in der Galerie anlegen, damit der Agent suchen kann.
                </div>
              )}
            </div>

            <div className="glass-card p-4">
              <div className="text-xs font-black text-white mb-2">Letzte Ergebnisse</div>
              {Object.keys(lastResults).length === 0 ? (
                <div className="text-[11px] font-mono text-slate-500">Noch keine Suchläufe – Agent starten oder manuelle Suche in der Galerie.</div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {Object.entries(lastResults).map(([id, res]) => {
                    const dev = devices.find((d) => d.id === id);
                    return (
                      <div key={id} className="bg-[#020617]/70 border border-white/5 rounded-lg px-3 py-2 text-[11px] font-mono">
                        <div className="flex items-center gap-2">
                          <span>{dev?.icon ?? '❔'} <b className="text-white">{dev?.shortName ?? id}</b></span>
                          <span className={res.found ? 'text-emerald-300' : 'text-slate-400'}>{res.found ? '✔ gefunden' : '✘ nicht gefunden'}</span>
                        </div>
                        {res.bestLocation && <div className="text-emerald-200 mt-1">{res.bestLocation.detail}</div>}
                        <div className="text-slate-500 mt-0.5">{res.sourcesChecked.length} Quellen geprüft · {new Date(res.timestamp).toLocaleTimeString('de-DE')}</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="glass-card p-4 md:col-span-2">
              <div className="text-xs font-black text-white mb-2">Quellen-Verfügbarkeit (real erkannt)</div>
              <div className="grid md:grid-cols-3 gap-1.5 max-h-56 overflow-y-auto">
                {availability.map((a) => {
                  const def = ROLLERGUARD_SOURCES.find((s) => s.id === a.sourceId);
                  const stats = learning[a.sourceId];
                  return (
                    <div key={a.sourceId} className="flex items-center gap-2 bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-1.5 text-[10px] font-mono">
                      <span className={a.available ? 'text-emerald-300' : 'text-slate-500'}>{a.available ? '✔' : '○'}</span>
                      <span className="text-slate-200 font-bold">{def?.name ?? a.sourceId}</span>
                      <span className="text-slate-500 truncate">{a.available ? '±' + def?.accuracyM + ' m' : REQUIREMENT_LABELS[def?.requirement ?? 'native']}</span>
                      {stats && <span className="text-orange-200 ml-auto">w={stats.weight}</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── GALERIE ── */}
        {tab === 'galerie' && (
          <div className="space-y-4">
            <div className="glass-card p-4">
              <div className="text-xs font-black text-white mb-2">Gerät hinzufügen</div>
              <div className="grid md:grid-cols-4 gap-2">
                <div><span className={labelCls}>Kurzname</span><input className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="z. B. Roller-1" /></div>
                <div><span className={labelCls}>Icon</span>
                  <select className={inputCls} value={newIcon} onChange={(e) => setNewIcon(e.target.value)}>
                    {DEVICE_ICONS.map((i) => <option key={i} value={i}>{i}</option>)}
                  </select>
                </div>
                <div><span className={labelCls}>MAC (optional)</span><input className={inputCls} value={newMac} onChange={(e) => setNewMac(e.target.value)} placeholder="AA:BB:CC:DD:EE:FF" /></div>
                <div className="flex items-end">
                  <button
                    className={`${btnCls} w-full`}
                    onClick={() => {
                      if (!newName.trim()) return;
                      whitelistStore.add({ shortName: newName.trim(), icon: newIcon, mac: newMac.trim() || undefined });
                      setNewName(''); setNewMac('');
                      refresh();
                    }}
                  >➕ Anlegen</button>
                </div>
              </div>
            </div>

            {devices.length === 0 ? (
              <div className="glass-card p-4 text-[11px] font-mono text-slate-500">Keine Geräte in der Whitelist – es werden keine Demo-Geräte angezeigt.</div>
            ) : (
              <div className="grid md:grid-cols-2 gap-3">
                {devices.map((d) => {
                  const res = lastResults[d.id];
                  return (
                    <div key={d.id} className="glass-card p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-xl">{d.icon}</span>
                        <span className="text-sm font-black text-white">{d.shortName}</span>
                        {d.mac && <span className="text-[10px] font-mono text-slate-500">{d.mac}</span>}
                        <button onClick={() => { whitelistStore.remove(d.id); refresh(); }} className="ml-auto text-rose-300 hover:text-rose-200 text-xs">✕</button>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-mono text-slate-300 mb-2 flex-wrap">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={d.active} onChange={(e) => { whitelistStore.update(d.id, { active: e.target.checked }); refresh(); }} className="accent-orange-500" />
                          aktiv
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={d.pushEnabled} onChange={(e) => { whitelistStore.update(d.id, { pushEnabled: e.target.checked }); refresh(); }} className="accent-orange-500" />
                          Push
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={d.vibration} onChange={(e) => { whitelistStore.update(d.id, { vibration: e.target.checked }); refresh(); }} className="accent-orange-500" />
                          Vibration
                        </label>
                        <select
                          value={d.alertSound}
                          onChange={(e) => { whitelistStore.update(d.id, { alertSound: e.target.value as 'laut' | 'leise' | 'aus' }); refresh(); }}
                          className="bg-slate-900 border border-slate-600 rounded px-1 py-0.5 text-[10px] text-slate-200"
                        >
                          <option value="laut">🔊 laut</option>
                          <option value="leise">🔉 leise</option>
                          <option value="aus">🔇 aus</option>
                        </select>
                        {res && <span className={res.found ? 'text-emerald-300' : 'text-slate-500'}>{res.found ? '✔ zuletzt gefunden' : '✘ zuletzt nicht gefunden'}</span>}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button onClick={() => void manualSearch(d)} className={btnCls}>🔍 Jetzt suchen</button>
                        <button onClick={() => void runAction(d, 'alarm')} className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-700 text-white hover:brightness-110 transition">🔔 Alarm (Chirp)</button>
                        <button onClick={() => void runAction(d, 'send_message')} className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 text-slate-300 hover:bg-white/20 transition">💬 Nachricht</button>
                        <button onClick={() => void runAction(d, 'motor_off')} className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 text-slate-300 hover:bg-white/20 transition">⚙ Motor aus</button>
                        <button onClick={() => void runAction(d, 'battery_disconnect')} className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 text-slate-300 hover:bg-white/20 transition">🔋 Batterie trennen</button>
                      </div>
                      {actionMsg && <div className="mt-2 text-[10px] font-mono text-orange-200">{actionMsg}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── KARTE ── */}
        {tab === 'karte' && (
          <div className="glass-card p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-black text-white">OpenStreetMap (echte Tiles, offline = Raster)</div>
              <div className="flex gap-2">
                <button className="px-2 py-1 rounded-lg bg-white/10 text-slate-200 text-xs" onClick={() => setZoom((z) => Math.max(3, z - 1))}>−</button>
                <span className="text-xs font-mono text-slate-400 self-center">Zoom {zoom}</span>
                <button className="px-2 py-1 rounded-lg bg-white/10 text-slate-200 text-xs" onClick={() => setZoom((z) => Math.min(18, z + 1))}>+</button>
              </div>
            </div>
            <div className="relative w-full h-[380px] overflow-hidden rounded-xl border border-white/10 bg-[#0a1020]">
              <div className="absolute" style={{ left: '50%', top: '50%', width: 768, height: 768, transform: 'translate(-50%,-50%)' }}>
                {tiles.map((t) => (
                  <img
                    key={t.key}
                    src={`https://tile.openstreetmap.org/${t.key}.png`}
                    alt=""
                    className="absolute w-[256px] h-[256px] opacity-90"
                    style={{ left: (t.x - centerTile.tileX + 1) * 256, top: (t.y - centerTile.tileY + 1) * 256 }}
                    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                  />
                ))}
                {markers.map((m) => {
                  const wp = worldPixel(m.lat, m.lng, zoom);
                  return (
                    <div
                      key={m.id}
                      className="absolute -translate-x-1/2 -translate-y-full text-center"
                      style={{ left: wp.x - gridLeft, top: wp.y - gridTop }}
                    >
                      <div className="text-lg leading-none drop-shadow">{m.label.split(' ')[0]}</div>
                      <div className="text-[9px] font-mono bg-black/70 text-orange-200 rounded px-1 whitespace-nowrap">{m.label.split(' ').slice(1).join(' ')}</div>
                    </div>
                  );
                })}
              </div>
              {markers.length === 0 && (
                <div className="absolute inset-x-0 bottom-2 text-center text-[10px] font-mono text-slate-500">
                  Noch keine Fundpositionen – Marker erscheinen nach erfolgreichen Suchen. Kartenkacheln: © OpenStreetMap-Mitwirkende.
                </div>
              )}
            </div>
            <div className="mt-2 text-[10px] font-mono text-slate-500">
              Zentrum: {mapCenter.lat.toFixed(5)}, {mapCenter.lng.toFixed(5)} · ohne Netz werden keine Kacheln geladen (Offline-Ehrlichkeit, keine Fake-Karte).
            </div>
          </div>
        )}

        {/* ── AGENT ── */}
        {tab === 'agent' && (
          <div className="grid md:grid-cols-2 gap-4">
            <div className="glass-card p-4 space-y-3">
              <div className="text-xs font-black text-white">Agent-Konfiguration</div>
              <div>
                <span className={labelCls}>Suchintervall (Sekunden)</span>
                <input type="number" min={5} className={inputCls} value={agentConfig.intervalSec}
                  onChange={(e) => { const v = Math.max(5, Number(e.target.value) || 30); const c = universalAgent.updateConfig({ intervalSec: v }); setAgentConfig(c); }} />
              </div>
              <div>
                <span className={labelCls}>Dauer</span>
                <select className={inputCls} value={agentConfig.duration === 'unlimited' ? 'unlimited' : String(agentConfig.duration)}
                  onChange={(e) => {
                    const v = e.target.value === 'unlimited' ? 'unlimited' : Number(e.target.value);
                    const c = universalAgent.updateConfig({ duration: v }); setAgentConfig(c);
                  }}>
                  <option value="unlimited">unbegrenzt</option>
                  <option value="5">5 Minuten</option>
                  <option value="15">15 Minuten</option>
                  <option value="60">60 Minuten</option>
                </select>
              </div>
              <div>
                <span className={labelCls}>Priorität</span>
                <select className={inputCls} value={agentConfig.priority}
                  onChange={(e) => { const c = universalAgent.updateConfig({ priority: e.target.value as 'low' | 'high' }); setAgentConfig(c); }}>
                  <option value="low">low</option>
                  <option value="high">high</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-[11px] font-mono text-slate-300 cursor-pointer">
                <input type="checkbox" checked={agentConfig.dynamicPriority} onChange={(e) => { const c = universalAgent.updateConfig({ dynamicPriority: e.target.checked }); setAgentConfig(c); }} className="accent-orange-500" />
                Dynamische Priorität (nach Fund schneller)
              </label>
              <label className="flex items-center gap-2 text-[11px] font-mono text-slate-300 cursor-pointer">
                <input type="checkbox" checked={agentConfig.learningMode} onChange={(e) => { const c = universalAgent.updateConfig({ learningMode: e.target.checked }); setAgentConfig(c); }} className="accent-orange-500" />
                Rekursives Lernen aktiv
              </label>
            </div>

            <div className="glass-card p-4">
              <div className="text-xs font-black text-white mb-2">Lern-Zustand (Quell-Gewichte)</div>
              {Object.keys(learning).length === 0 ? (
                <div className="text-[11px] font-mono text-slate-500">Noch keine Lern-Daten – Gewichte entstehen aus echten Suchergebnissen.</div>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {Object.entries(learning).map(([id, s]) => (
                    <div key={id} className="flex items-center gap-2 bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-1.5 text-[10px] font-mono">
                      <span className="text-slate-200 font-bold w-28 truncate">{ROLLERGUARD_SOURCES.find((x) => x.id === id)?.name ?? id}</span>
                      <span className="text-slate-400">{s.successes}/{s.attempts} Erfolge</span>
                      <span className="text-orange-200 ml-auto">Gewicht {s.weight}</span>
                    </div>
                  ))}
                </div>
              )}
              <button onClick={() => { recursiveLearner.reset(); refresh(); }} className="mt-3 px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 text-slate-300 hover:bg-white/20 transition">
                Lern-Daten zurücksetzen
              </button>
            </div>
          </div>
        )}

        {/* ── LOG ── */}
        {tab === 'log' && (
          <div className="glass-card p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-black text-white">Log-Trace (vollständige Historie)</div>
              <button onClick={() => { logTrace.clear(); refresh(); }} className="px-3 py-1 rounded-xl text-xs font-bold bg-white/10 text-slate-300 hover:bg-white/20 transition">🗑 Leeren</button>
            </div>
            {logs.length === 0 ? (
              <div className="text-[11px] font-mono text-slate-500">Noch keine Einträge.</div>
            ) : (
              <div className="space-y-1 max-h-[420px] overflow-y-auto">
                {logs.map((l, i) => (
                  <div key={i} className="bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-1.5 text-[10px] font-mono flex items-start gap-2">
                    <span className={
                      l.level === 'found' ? 'text-emerald-300' : l.level === 'error' ? 'text-rose-300' : l.level === 'action' ? 'text-orange-200' : 'text-slate-400'
                    }>
                      {l.level === 'found' ? '✔' : l.level === 'error' ? '✘' : '·'}
                    </span>
                    <span className="text-slate-500">{new Date(l.time).toLocaleTimeString('de-DE')}</span>
                    <span className="text-slate-200">{l.message}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── KNOTEN & MUSTER ── */}
        {tab === 'knoten' && (
          <div className="grid md:grid-cols-2 gap-4">
            {/* Öffentliche Abfrageknoten */}
            <div className="glass-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-black text-white">🌐 Öffentliche Abfrageknoten (key-los)</div>
                <button onClick={() => void runEndpointCheck()} disabled={endpointsBusy} className="px-3 py-1 rounded-xl text-xs font-bold bg-gradient-to-br from-orange-600 to-amber-700 text-white hover:brightness-110 transition disabled:opacity-50">
                  {endpointsBusy ? 'Prüfe…' : '🔄 Erreichbarkeit prüfen'}
                </button>
              </div>
              <div className="space-y-1.5">
                {endpoints.length === 0 && (
                  <div className="text-[11px] font-mono text-slate-500">Noch nicht geprüft – Button starten (echter HTTP-Check).</div>
                )}
                {endpoints.map((e) => (
                  <div key={e.id} className="bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-1.5 text-[10px] font-mono flex items-center gap-2">
                    <span className={e.reachable === true ? 'text-emerald-300' : e.reachable === false ? 'text-rose-300' : 'text-slate-500'}>
                      {e.reachable === true ? '✔' : e.reachable === false ? '✘' : '○'}
                    </span>
                    <span className="text-slate-200 flex-1 truncate">{e.name}</span>
                    <span className="text-slate-500">{e.requiresKey ? '🔑 Key' : e.detail}</span>
                    {e.latencyMs !== null && <span className="text-amber-200">{e.latencyMs} ms</span>}
                  </div>
                ))}
              </div>

              {/* IP-Geolokalisierung */}
              <button onClick={() => void runIpGeo()} className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 text-slate-200 hover:bg-white/20 transition">
                📍 IP-Geolokalisierung (ip-api.com)
              </button>
              {ipGeo && (
                <div className="bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-2 text-[10px] font-mono">
                  {ipGeo.ok ? (
                    <div className="text-emerald-200">
                      IP {ipGeo.query} → {ipGeo.city}, {ipGeo.country} ({ipGeo.lat}, {ipGeo.lon}) · ISP: {ipGeo.isp}
                    </div>
                  ) : (
                    <div className="text-rose-300">Fehler: {ipGeo.error}</div>
                  )}
                </div>
              )}

              {/* MAC-OUI */}
              <div className="flex gap-2">
                <input value={macInput} onChange={(e) => setMacInput(e.target.value)} placeholder="MAC (AA:BB:CC:DD:EE:FF)" className="bg-[#020617]/80 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:ring-1 focus:ring-orange-400/60 flex-1" />
                <button onClick={() => void runOui()} disabled={!macInput.trim()} className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 text-slate-200 hover:bg-white/20 transition disabled:opacity-40">🏷️ Hersteller</button>
              </div>
              {ouiResult && (
                <div className="bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-2 text-[10px] font-mono">
                  {ouiResult.ok ? (
                    <div className="text-emerald-200">{ouiResult.mac} → {ouiResult.company}{ouiResult.country ? ` (${ouiResult.country})` : ''}</div>
                  ) : (
                    <div className="text-rose-300">{ouiResult.error}</div>
                  )}
                </div>
              )}
            </div>

            {/* Zeitmuster + Akustik + Check-In */}
            <div className="glass-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-black text-white">📈 Zeitmuster (rekursives Lernen L2)</div>
                <button onClick={refreshPatterns} className="px-3 py-1 rounded-xl text-xs font-bold bg-white/10 text-slate-200 hover:bg-white/20 transition">🔄 Analysieren</button>
              </div>
              {patterns.length === 0 ? (
                <div className="text-[11px] font-mono text-slate-500">Noch keine Sichtungen aufgezeichnet – Muster entstehen aus echten Funden.</div>
              ) : (
                <div className="space-y-1.5">
                  {patterns.map((pat) => {
                    const dev = devices.find((d) => d.id === pat.deviceId);
                    return (
                      <div key={pat.deviceId} className="bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-2 text-[10px] font-mono">
                        <div className="flex items-center gap-2">
                          <span className="text-slate-200 font-bold">{dev?.icon ?? '❔'} {dev?.shortName ?? pat.deviceId}</span>
                          <span className="text-slate-500">{pat.foundCount}/{pat.totalSightings} Funde</span>
                          <span className="text-amber-200">Konfidenz: {pat.confidence}</span>
                        </div>
                        <div className="text-slate-400 mt-0.5">
                          {pat.bestHour !== null
                            ? `Bestes Zeitfenster: ${String(pat.bestHour).padStart(2, '0')}:00–${String(pat.bestHour + 1).padStart(2, '0')}:00 Uhr`
                            : 'Zu wenig Daten für eine Zeitfenster-Vorhersage'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Akustische Ortung */}
              <div className="pt-2 border-t border-white/10">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-black text-white">🔊 Akustische Ortung (Chirp-Detektion)</div>
                  <button onClick={() => void runAcoustic()} disabled={acousticBusy} className="px-3 py-1 rounded-xl text-xs font-bold bg-white/10 text-slate-200 hover:bg-white/20 transition disabled:opacity-50">
                    {acousticBusy ? 'Höre…' : '🎙 Lauschen'}
                  </button>
                </div>
                {acoustic && (
                  <div className="bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-2 text-[10px] font-mono">
                    <div className={acoustic.ok ? 'text-emerald-200' : 'text-rose-300'}>{acoustic.detail}</div>
                    {acoustic.targetDetected !== undefined && (
                      <div className={acoustic.targetDetected ? 'text-emerald-300' : 'text-slate-400'}>
                        Zielfrequenz (1200 Hz): {acoustic.targetDetected ? '✅ erkannt' : 'nicht erkannt'}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* NTAG Check-In/Out */}
              <div className="pt-2 border-t border-white/10">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-black text-white">🏷️ NTAG Check-In/Out {webNfcAvailable() ? '(WebNFC aktiv)' : '(WebNFC nicht verfügbar)'}</div>
                </div>
                <div className="flex flex-wrap gap-2 mb-2">
                  <button onClick={() => void runNfcCheck('in')} className="px-3 py-1 rounded-xl text-xs font-bold bg-emerald-700 text-white hover:brightness-110 transition">📥 NFC Check-In</button>
                  <button onClick={() => void runNfcCheck('out')} className="px-3 py-1 rounded-xl text-xs font-bold bg-slate-700 text-white hover:brightness-110 transition">📤 NFC Check-Out</button>
                  <button onClick={() => manualCheck('in')} className="px-3 py-1 rounded-xl text-xs font-bold bg-white/10 text-slate-200 hover:bg-white/20 transition">✍️ Manuell In</button>
                </div>
                {nfcMsg && <div className="text-[10px] font-mono text-orange-200 mb-2">{nfcMsg}</div>}
                {checkins.length > 0 && (
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {checkins.map((c, i) => (
                      <div key={i} className="bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-1 text-[10px] font-mono flex items-center gap-2">
                        <span className={c.type === 'in' ? 'text-emerald-300' : 'text-slate-400'}>{c.type === 'in' ? '📥' : '📤'}</span>
                        <span className="text-slate-500">{new Date(c.time).toLocaleTimeString('de-DE')}</span>
                        <span className="text-slate-200">{c.tagId}</span>
                        <span className="text-slate-500">@ {c.station}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

                <div className="text-[10px] font-mono text-slate-600">
          RollerGuard Pro · {ROLLERGUARD_SOURCES.length} Quellen · ehrliche Verfügbarkeit · rekursives Lernen · keine simulierten Funde
        </div>
      </div>
    </div>
  );
}
