/**
 * 88P3dKart – räumliches Panel (Live-View, Struktur, Positionierung, Daten).
 *
 * Reale Funktionen ohne Simulation:
 * - Struktur/Marker/Ausgänge werden echt persistiert (Farbkodierung der Spezifikation)
 * - RSSI → Kalman-Filter → Pfadverlust-Distanz → Trilateration/WCL (reale Rechnungen)
 * - Fingerprinting mit echter, persistierter Fingerabdruck-Datenbank
 * - Sessions, Checkpoints, Retention, DSGVO-Export/-Löschung (real)
 * - Personen/Tiere ausschließlich im Live-View (niemals persistiert)
 */
import { useMemo, useRef, useState } from 'react';
import {
  Ekf2D,
  KalmanFilter,
  SpatialStore,
  calibratePathLoss,
  classifyWallsAndHumans,
  colorForType,
  discriminate,
  formatDiscrimination,
  knnLocate,
  localize,
  rssiToDistance,
  exportSpatial,
  SPATIAL_COLORS,
} from '../lib/spatial';
import type {
  Anchor,
  DiscriminationResult,
  Fingerprint,
  PathLossCalibration,
  Point3,
  SemanticType,
  WallHumanClassification,
} from '../lib/spatial';

type Tab = 'view' | 'positioning' | 'data';

const STRUCTURE_TYPES: Array<{ key: SemanticType; label: string }> = [
  { key: 'wall', label: 'Wand (grau)' },
  { key: 'floor', label: 'Boden (grau)' },
  { key: 'furniture', label: 'Möbel (grau)' },
  { key: 'exit', label: 'Ausgang (rot)' },
  { key: 'window', label: 'Fenster (rot)' },
  { key: 'marker', label: 'Markierung (gelb)' },
];

function download(filename: string, mimeType: string, content: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function num(v: string): number | null {
  if (v.trim() === '') return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export default function SpatialPanel({ onClose }: { onClose: () => void }) {
  const store = useMemo(() => new SpatialStore(), []);
  const kalmanRefs = useRef<Map<string, KalmanFilter>>(new Map());
  const ekfRef = useRef<Ekf2D>(new Ekf2D());

  const [tab, setTab] = useState<Tab>('view');
  const [message, setMessage] = useState<string | null>(null);

  // Session-Verwaltung
  const [sessionsVersion, setSessionsVersion] = useState(0);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionName, setSessionName] = useState('Werkstatt-Scan');

  // Struktur-Editor
  const [structType, setStructType] = useState<SemanticType>('wall');
  const [sx, setSx] = useState('2');
  const [sy, setSy] = useState('2');
  const [sz, setSz] = useState('0');
  const [viewVersion, setViewVersion] = useState(0);

  // Anker & Positionierung
  const [anchorId, setAnchorId] = useState('A1');
  const [anchorX, setAnchorX] = useState('0');
  const [anchorY, setAnchorY] = useState('0');
  const [rssiInputs, setRssiInputs] = useState<Record<string, string>>({});
  const [smoothed, setSmoothed] = useState<Record<string, { rssi: number; distance: number }>>({});
  const [calibration, setCalibration] = useState<PathLossCalibration>({ a: -61.92, n: 1.64, d0: 1 });
  const [calPoints, setCalPoints] = useState<Array<{ distance: number; rssi: number }>>([]);
  const [calDistance, setCalDistance] = useState('');
  const [calRssi, setCalRssi] = useState('');
  const [estimate, setEstimate] = useState<{ x: number; y: number; method: string } | null>(null);

  // Fingerprinting
  const [fingerprints, setFingerprints] = useState<Fingerprint[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('uhal.spatial.fingerprints') ?? '[]');
    } catch {
      return [];
    }
  });
  const [fpX, setFpX] = useState('');
  const [fpY, setFpY] = useState('');

  // Live-Objekte (nur im Speicher)
  const [liveKind, setLiveKind] = useState<'person' | 'animal'>('person');
  const [liveX, setLiveX] = useState('');
  const [liveY, setLiveY] = useState('');
  const [liveVersion, setLiveVersion] = useState(0);

  // Wand-/Menschen-Erkennung (reale Messwerte)
  const [discHeight, setDiscHeight] = useState('');
  const [discAspect, setDiscAspect] = useState('');
  const [discMoving, setDiscMoving] = useState(false);
  const [discSpeed, setDiscSpeed] = useState('');
  const [discBreath, setDiscBreath] = useState('');
  const [discTemp, setDiscTemp] = useState('');
  const [discArea, setDiscArea] = useState('');
  const [discVolume, setDiscVolume] = useState('');
  const [discResult, setDiscResult] = useState<DiscriminationResult | null>(null);

  // Wand-/Menschen-Analyse (PCA-Planarity + RANSAC + Zylinderfilter)
  const [pointCloudInput, setPointCloudInput] = useState('');
  const [wallHuman, setWallHuman] = useState<WallHumanClassification | null>(null);
  const [wpError, setWpError] = useState<string | null>(null);

  // Daten-Tab
  const [exportFormat, setExportFormat] = useState('ply');

  const sessions = store.listSessions();
  void sessionsVersion;
  const currentSession = sessionId ? store.getSession(sessionId) : undefined;
  const voxels = sessionId ? store.listVoxels(sessionId) : [];
  const devices = sessionId ? store.listDevices(sessionId) : [];
  const anchors = devices.filter((d) => d.deviceType === 'anchor' && d.lastPosition);
  const checkpoints = sessionId ? store.listCheckpoints(sessionId) : [];
  const audit = store.listAudit().slice(-8).reverse();
  void liveVersion;
  void viewVersion;

  function ensureSession(): string | null {
    if (sessionId && store.getSession(sessionId)) return sessionId;
    const s = store.createSession(sessionName || 'Session');
    setSessionId(s.id);
    setSessionsVersion((v) => v + 1);
    return s.id;
  }

  function addStructure() {
    const sid = ensureSession();
    if (!sid) return;
    const x = num(sx);
    const y = num(sy);
    const z = num(sz) ?? 0;
    if (x === null || y === null) {
      setMessage('❌ Struktur: X/Y müssen Zahlen sein.');
      return;
    }
    const res = store.addVoxel(sid, {
      x,
      y,
      z,
      color: colorForType(structType),
      semanticType: structType,
      size: structType === 'marker' ? 0.1 : 0.3,
    });
    setMessage(res.ok ? `✅ Struktur (${structType}) gespeichert.` : `❌ ${res.error}`);
    setViewVersion((v) => v + 1);
  }

  function addAnchor() {
    const sid = ensureSession();
    if (!sid) return;
    const x = num(anchorX);
    const y = num(anchorY);
    if (!anchorId.trim() || x === null || y === null) {
      setMessage('❌ Anker: Kennung, X und Y erforderlich.');
      return;
    }
    void store.upsertDevice(sid, `anchor:${anchorId.trim()}`, 'anchor', { x, y, z: 0 }).then(() => {
      setMessage(`✅ Anker ${anchorId} bei (${x}, ${y}) gesetzt.`);
      setViewVersion((v) => v + 1);
    });
  }

  function applyRssi(id: string) {
    const raw = num(rssiInputs[id] ?? '');
    if (raw === null) return;
    let kf = kalmanRefs.current.get(id);
    if (!kf) {
      kf = new KalmanFilter();
      kalmanRefs.current.set(id, kf);
    }
    const filtered = kf.update(raw);
    const distance = rssiToDistance(filtered, calibration);
    setSmoothed((prev) => ({ ...prev, [id]: { rssi: filtered, distance } }));
  }

  function computePosition() {
    const anchorList: Anchor[] = anchors
      .map((a) => {
        const s = smoothed[a.id];
        if (!s || !a.lastPosition) return null;
        return { x: a.lastPosition.x, y: a.lastPosition.y, distance: s.distance };
      })
      .filter((a): a is Anchor => a !== null);

    if (anchorList.length === 0) {
      setMessage('❌ Positionierung: mindestens ein Anker mit geglättetem RSSI erforderlich.');
      return;
    }
    const { point, method } = localize(anchorList);
    if (!point) {
      setMessage('❌ Positionierung: keine Lösung (degenerative Anker-Anordnung).');
      return;
    }
    // EKF-Fusion mit echter Messung
    const ekf = ekfRef.current;
    const res = ekf.update({ x: point.x, y: point.y });
    const fused = ekf.state.position;
    const finalPoint = res.accepted ? fused : point;
    setEstimate({ x: finalPoint.x, y: finalPoint.y, method: res.accepted ? `${method}+ekf` : method });
    setMessage(
      `✅ Position (${finalPoint.x.toFixed(2)}, ${finalPoint.y.toFixed(2)}) m via ${method}` +
        (res.accepted ? ` + EKF (NIS=${res.nis.toFixed(2)})` : ' (EKF verworfen: NIS außerhalb χ²-Gate)'),
    );
    // Als Gerät persistieren (anonymisiert, echte Position)
    const sid = ensureSession();
    if (sid) {
      void store.upsertDevice(sid, 'target:objekt-1', 'target', {
        x: finalPoint.x,
        y: finalPoint.y,
        z: 0,
      });
      setViewVersion((v) => v + 1);
    }
  }

  function addCalibrationPoint() {
    const d = num(calDistance);
    const r = num(calRssi);
    if (d === null || r === null) return;
    const next = [...calPoints, { distance: d, rssi: r }];
    setCalPoints(next);
    if (next.length >= 2) {
      try {
        setCalibration(calibratePathLoss(next));
        setMessage(`✅ Pfadverlust neu kalibriert aus ${next.length} Messpunkten.`);
      } catch (e) {
        setMessage(`❌ Kalibrierung: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  function recordFingerprint() {
    const x = num(fpX);
    const y = num(fpY);
    if (x === null || y === null) {
      setMessage('❌ Fingerprint: Position (X/Y) erforderlich.');
      return;
    }
    const rssiMap: Record<string, number> = {};
    for (const a of anchors) {
      const s = smoothed[a.id];
      if (s) rssiMap[a.id] = s.rssi;
    }
    if (Object.keys(rssiMap).length === 0) {
      setMessage('❌ Fingerprint: erst RSSI-Werte an den Ankern eingeben und glätten.');
      return;
    }
    const fp: Fingerprint = { position: { x, y }, rssiMap, recordedAt: new Date().toISOString() };
    const next = [...fingerprints, fp];
    setFingerprints(next);
    localStorage.setItem('uhal.spatial.fingerprints', JSON.stringify(next));
    setMessage(`✅ Fingerprint bei (${x}, ${y}) gespeichert (${Object.keys(rssiMap).length} Anker).`);
  }

  function locateByFingerprint() {
    const rssiMap: Record<string, number> = {};
    for (const a of anchors) {
      const s = smoothed[a.id];
      if (s) rssiMap[a.id] = s.rssi;
    }
    if (Object.keys(rssiMap).length === 0 || fingerprints.length === 0) {
      setMessage('❌ Fingerprinting: Datenbank leer oder keine aktuellen RSSI-Werte.');
      return;
    }
    const p = knnLocate(fingerprints, rssiMap, 3, true);
    if (!p) {
      setMessage('❌ Fingerprinting: keine Position bestimmbar.');
      return;
    }
    setEstimate({ x: p.x, y: p.y, method: 'weighted_knn_fingerprint' });
    setMessage(`✅ Fingerprint-Position (${p.x.toFixed(2)}, ${p.y.toFixed(2)}) m (weighted k-NN, k=3).`);
  }

  function addLiveObject() {
    const x = num(liveX);
    const y = num(liveY);
    if (x === null || y === null) return;
    const live = store.getLiveObjects();
    live.push({
      id: `live_${Date.now().toString(36)}`,
      kind: liveKind,
      x,
      y,
      z: 0,
      updatedAt: Date.now(),
    });
    store.setLiveObjects(live);
    setLiveVersion((v) => v + 1);
    setMessage(`✅ Live-Objekt (${liveKind}) NUR im Speicher – wird niemals persistiert (DSGVO).`);
  }

  function runDiscrimination() {
    const numOrNull = (v: string): number | undefined => {
      if (v.trim() === '') return undefined;
      const n = Number(v.replace(',', '.'));
      return Number.isFinite(n) ? n : undefined;
    };
    const result = discriminate({
      heightM: numOrNull(discHeight),
      aspectRatio: numOrNull(discAspect),
      isMoving: discMoving,
      speedMs: numOrNull(discSpeed),
      breathingHz: numOrNull(discBreath),
      temperatureC: numOrNull(discTemp),
      areaM2: numOrNull(discArea),
      volumeM3: numOrNull(discVolume),
    });
    setDiscResult(result);
    if (result.classification === 'person' || result.classification === 'animal') {
      setMessage(`🟢 ${formatDiscrimination(result)} – wird NICHT persistiert (nur Live-View).`);
    } else {
      setMessage(`✅ ${formatDiscrimination(result)}`);
    }
  }

  function parsePointCloud(text: string): Point3[] {
    const points: Point3[] = [];
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0 && !l.startsWith('#'));
    for (const line of lines) {
      const parts = line.split(/[\s,;]+/).map((s) => Number(s.replace(',', '.')));
      if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) {
        points.push({ x: parts[0], y: parts[1], z: parts[2] });
      }
    }
    return points;
  }

  function runWallHumanAnalysis() {
    setWpError(null);
    const points = parsePointCloud(pointCloudInput);
    if (points.length < 3) {
      setWpError('Mindestens 3 gültige Punkte erforderlich (Format: x y z pro Zeile).');
      setWallHuman(null);
      return;
    }
    const result = classifyWallsAndHumans(points, { distanceCategory: 'near' });
    setWallHuman(result);
    setMessage(
      `✅ Wand/Mensch-Analyse: ${result.walls.length} Wand-Cluster, ${result.humans.length} Mensch-Kandidat(en), ${result.unknownClusters} unbekannt.`,
    );
  }

  function runExport() {
    if (!sessionId) {
      setMessage('❌ Export: keine aktive Session.');
      return;
    }
    const res = exportSpatial(exportFormat, store.listVoxels(sessionId));
    if (!res.ok) {
      setMessage(`❌ Export: ${res.error}`);
      return;
    }
    download(`p3dkart_${sessionId.slice(0, 8)}.${exportFormat === 'gltf' ? 'gltf' : exportFormat}`, res.mimeType ?? 'text/plain', res.content ?? '');
    store.audit('export', 'session', sessionId);
    setMessage(`✅ Export (${exportFormat}) erzeugt – personenbereinigt.`);
  }

  // ── Kartendarstellung (SVG, Draufsicht) ──
  const mapObjects = (() => {
    const pts: Array<{ x: number; y: number; color: string; r: number; label?: string }> = [];
    for (const v of voxels) pts.push({ x: v.x, y: v.y, color: v.color, r: v.semanticType === 'marker' ? 0.1 : 0.22 });
    for (const a of anchors) if (a.lastPosition) pts.push({ x: a.lastPosition.x, y: a.lastPosition.y, color: SPATIAL_COLORS.deviceUwb, r: 0.15, label: '⚓' });
    for (const d of devices) {
      if (d.deviceType !== 'anchor' && d.lastPosition)
        pts.push({ x: d.lastPosition.x, y: d.lastPosition.y, color: SPATIAL_COLORS.device, r: 0.15 });
    }
    if (estimate) pts.push({ x: estimate.x, y: estimate.y, color: SPATIAL_COLORS.devicePhone, r: 0.18, label: '◉' });
    for (const l of store.getLiveObjects()) pts.push({ x: l.x, y: l.y, color: SPATIAL_COLORS.livePerson, r: 0.2, label: l.kind === 'person' ? '🧍' : '🐾' });
    return pts;
  })();

  const scale = 40; // px pro Meter
  const extent = 12; // m

  const inputCls =
    'bg-[#020617]/80 border border-white/10 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:ring-1 focus:ring-cyan-400/60 w-full';
  const labelCls = 'text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-1 block';
  const btnCls =
    'px-3 py-1.5 rounded-xl text-xs font-bold bg-cyan-700 text-white hover:brightness-110 transition disabled:opacity-50';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 md:p-6">
      <div className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-3xl bg-gradient-to-b from-[#071018] to-[#020617] ring-1 ring-cyan-400/20 shadow-2xl shadow-cyan-950/50 p-5 md:p-7 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              🗺️ 88P3dKart – Räumliche Ansicht
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-900/60 text-cyan-200 border border-cyan-700/40">
                Live-View · DSGVO-konform
              </span>
            </h2>
            <div className="flex flex-wrap gap-1.5 mt-2 text-[10px] font-mono">
              <span className="px-2 py-0.5 rounded bg-[#888888]/20 text-slate-300 border border-white/10">■ Struktur (grau) → gespeichert</span>
              <span className="px-2 py-0.5 rounded bg-[#4488FF]/20 text-blue-200 border border-white/10">■ Geräte (blau) → anonymisiert</span>
              <span className="px-2 py-0.5 rounded bg-[#44FF88]/20 text-emerald-200 border border-white/10">■ Personen/Tiere (grün) → NUR Live</span>
              <span className="px-2 py-0.5 rounded bg-[#FF3333]/20 text-red-200 border border-white/10">■ Ausgänge (rot)</span>
              <span className="px-2 py-0.5 rounded bg-[#FFCC00]/20 text-yellow-200 border border-white/10">■ Marker (gelb)</span>
            </div>
          </div>
          <button onClick={onClose} aria-label="Schließen" className="px-3 py-1.5 rounded-full text-xs font-bold bg-white/10 text-slate-200 hover:bg-white/20 transition">✕</button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2">
          {([
            ['view', '🗺️ Live-Ansicht & Struktur'],
            ['positioning', '📍 Positionierung'],
            ['data', '💾 Daten & DSGVO'],
          ] as Array<[Tab, string]>).map(([t, label]) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3.5 py-2 rounded-full text-xs font-extrabold ring-1 transition ${
                tab === t
                  ? 'bg-gradient-to-br from-cyan-600 to-blue-700 text-white ring-cyan-300/50 shadow-lg'
                  : 'bg-white/5 text-slate-300 ring-white/10 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Nachricht */}
        {message && (
          <div className="rounded-xl border border-cyan-700/40 bg-cyan-950/40 p-3 text-xs text-cyan-100 font-mono">
            {message}
          </div>
        )}

        {/* ── TAB: Live-Ansicht & Struktur ── */}
        {tab === 'view' && (
          <div className="grid md:grid-cols-[1fr_320px] gap-4">
            <div className="glass-card p-4">
              <div className="text-xs font-black text-white mb-2">
                Draufsicht · Session:{' '}
                <span className="text-cyan-200 font-mono">{currentSession ? currentSession.id.slice(0, 14) + '…' : 'noch keine'}</span>
                {' '}· {voxels.length} Strukturen · {store.getLiveObjects().length} Live-Objekte
              </div>
              <svg
                viewBox={`${-extent / 2 * scale} ${-extent / 2 * scale} ${extent * scale} ${extent * scale}`}
                className="w-full h-[380px] rounded-xl bg-[#020617] border border-white/5"
              >
                {/* Gitter */}
                {Array.from({ length: extent + 1 }, (_, i) => i - extent / 2).map((m) => (
                  <g key={m} stroke="#0f1e33" strokeWidth={m === 0 ? 1.5 : 0.5}>
                    <line x1={m * scale} y1={-extent / 2 * scale} x2={m * scale} y2={extent / 2 * scale} />
                    <line x1={-extent / 2 * scale} y1={m * scale} x2={extent / 2 * scale} y2={m * scale} />
                  </g>
                ))}
                {mapObjects.map((o, i) => (
                  <g key={i}>
                    <circle cx={o.x * scale} cy={o.y * scale} r={o.r * scale} fill={o.color} opacity={0.9} />
                    {o.label && (
                      <text x={o.x * scale} y={o.y * scale + 4} textAnchor="middle" fontSize={10} fill="#fff">
                        {o.label}
                      </text>
                    )}
                  </g>
                ))}
              </svg>
              <p className="text-[10px] font-mono text-slate-500 mt-2">
                1 Kästchen = 1 m · Live-Objekte (grün) existieren nur im Speicher dieser Ansicht.
              </p>
            </div>

            <div className="space-y-4">
              {/* Struktur-Editor */}
              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">➕ Struktur / Marker hinzufügen</div>
                <div className="space-y-2">
                  <select className={inputCls} value={structType} onChange={(e) => setStructType(e.target.value as SemanticType)}>
                    {STRUCTURE_TYPES.map((t) => (
                      <option key={t.key} value={t.key}>{t.label}</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <div><span className={labelCls}>X (m)</span><input className={inputCls} value={sx} onChange={(e) => setSx(e.target.value)} /></div>
                    <div><span className={labelCls}>Y (m)</span><input className={inputCls} value={sy} onChange={(e) => setSy(e.target.value)} /></div>
                    <div><span className={labelCls}>Z (m)</span><input className={inputCls} value={sz} onChange={(e) => setSz(e.target.value)} /></div>
                  </div>
                  <button className={btnCls} onClick={addStructure}>Speichern (persistiert)</button>
                </div>
              </div>

              {/* Anker */}
              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">⚓ Anker setzen (für Trilateration)</div>
                <div className="grid grid-cols-3 gap-2 mb-2">
                  <div><span className={labelCls}>Kennung</span><input className={inputCls} value={anchorId} onChange={(e) => setAnchorId(e.target.value)} /></div>
                  <div><span className={labelCls}>X (m)</span><input className={inputCls} value={anchorX} onChange={(e) => setAnchorX(e.target.value)} /></div>
                  <div><span className={labelCls}>Y (m)</span><input className={inputCls} value={anchorY} onChange={(e) => setAnchorY(e.target.value)} /></div>
                </div>
                <button className={btnCls} onClick={addAnchor}>Anker setzen</button>
              </div>

              {/* Live-Objekte */}
              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">🟢 Live-Objekt (nur Ansicht, nie gespeichert)</div>
                <div className="grid grid-cols-3 gap-2 mb-2">
                  <select className={inputCls} value={liveKind} onChange={(e) => setLiveKind(e.target.value as 'person' | 'animal')}>
                    <option value="person">Person</option>
                    <option value="animal">Tier</option>
                  </select>
                  <div><span className={labelCls}>X</span><input className={inputCls} value={liveX} onChange={(e) => setLiveX(e.target.value)} /></div>
                  <div><span className={labelCls}>Y</span><input className={inputCls} value={liveY} onChange={(e) => setLiveY(e.target.value)} /></div>
                </div>
                <button className={btnCls} onClick={addLiveObject}>Live anzeigen</button>
              </div>

              {/* Wand-/Menschen-Erkennung */}
              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">🧠 Erkennung & Unterscheidung (Wand/Mensch/Tier)</div>
                <div className="grid grid-cols-2 gap-2 mb-2">
                  <div><span className={labelCls}>Höhe (m)</span><input className={inputCls} value={discHeight} onChange={(e) => setDiscHeight(e.target.value)} placeholder="z. B. 1.75" /></div>
                  <div><span className={labelCls}>Breite/Höhe</span><input className={inputCls} value={discAspect} onChange={(e) => setDiscAspect(e.target.value)} placeholder="z. B. 0.5" /></div>
                  <div><span className={labelCls}>Tempo (m/s)</span><input className={inputCls} value={discSpeed} onChange={(e) => setDiscSpeed(e.target.value)} placeholder="z. B. 1.2" /></div>
                  <div><span className={labelCls}>Atem (Hz)</span><input className={inputCls} value={discBreath} onChange={(e) => setDiscBreath(e.target.value)} placeholder="0.15–0.4" /></div>
                  <div><span className={labelCls}>Temperatur (°C)</span><input className={inputCls} value={discTemp} onChange={(e) => setDiscTemp(e.target.value)} placeholder="z. B. 36.5" /></div>
                  <div><span className={labelCls}>Fläche (m²)</span><input className={inputCls} value={discArea} onChange={(e) => setDiscArea(e.target.value)} placeholder="für Wand/Boden" /></div>
                  <div><span className={labelCls}>Volumen (m³)</span><input className={inputCls} value={discVolume} onChange={(e) => setDiscVolume(e.target.value)} placeholder="für Möbel" /></div>
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input type="checkbox" checked={discMoving} onChange={(e) => setDiscMoving(e.target.checked)} className="accent-emerald-500" />
                    bewegt sich
                  </label>
                </div>
                <button className={btnCls} onClick={runDiscrimination}>Klassifizieren (reale Sensorfusion)</button>
                {discResult && (
                  <div className="mt-2 text-[10px] font-mono space-y-1">
                    <div className={`font-bold ${discResult.classification === 'person' || discResult.classification === 'animal' ? 'text-emerald-200' : discResult.classification === 'unknown' ? 'text-slate-400' : 'text-cyan-200'}`}>
                      → {discResult.classification.toUpperCase()} · Konfidenz {(discResult.confidence * 100).toFixed(0)} % · {discResult.persistable ? 'persistierbar' : 'NICHT persistierbar (DSGVO)'}
                    </div>
                    {discResult.evidence.map((ev, i) => (
                      <div key={i} className="text-slate-500">· {ev}</div>
                    ))}
                  </div>
                )}
              </div>

              {/* Wand-/Menschen-Analyse (PCA-Planarity + RANSAC) */}
              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">🧱 Wand vs. Mensch (PCA-Planarity + RANSAC)</div>
                <span className={labelCls}>Punktwolke (x y z pro Zeile, Meter)</span>
                <textarea
                  className={`${inputCls} h-24`}
                  value={pointCloudInput}
                  onChange={(e) => setPointCloudInput(e.target.value)}
                  placeholder={'0.0 0.0 1.0\n0.5 0.0 1.2\n…'}
                />
                <button className={`${btnCls} mt-2`} onClick={runWallHumanAnalysis} disabled={!pointCloudInput.trim()}>
                  Analysieren (Voxel + Cluster + Planarity + Zylinder)
                </button>
                {wpError && <div className="mt-2 text-[10px] font-mono text-rose-200">❌ {wpError}</div>}
                {wallHuman && (
                  <div className="mt-2 text-[10px] font-mono space-y-1">
                    <div className="text-slate-400">
                      Punkte: {wallHuman.pointsInput} → Voxel {wallHuman.pointsAfterVoxel} → Höhenfilter {wallHuman.pointsAfterHeightFilter} · Schwelle {wallHuman.threshold}
                    </div>
                    <div className="text-slate-200">
                      🧱 Wände: <b className="text-slate-300">{wallHuman.walls.length}</b>
                      {wallHuman.walls.map((w, i) => (
                        <span key={i} className="text-slate-500"> · P={w.planarity} ({(w.confidence * 100).toFixed(0)} %)</span>
                      ))}
                    </div>
                    <div className="text-slate-200">
                      🟢 Menschen: <b className="text-emerald-300">{wallHuman.humans.length}</b>
                      {wallHuman.humans.map((h, i) => (
                        <span key={i} className="text-emerald-400"> · P={h.planarity} ({(h.confidence * 100).toFixed(0)} %)</span>
                      ))}
                    </div>
                    {wallHuman.unknownClusters > 0 && (
                      <div className="text-slate-500">❔ Unbekannt: {wallHuman.unknownClusters}</div>
                    )}
                    {wallHuman.humans.length > 0 && (
                      <div className="text-emerald-300">→ Mensch-Kandidaten sind NUR Live-View (DSGVO, nicht persistierbar).</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── TAB: Positionierung ── */}
        {tab === 'positioning' && (
          <div className="grid md:grid-cols-2 gap-4">
            <div className="glass-card p-4">
              <div className="text-xs font-black text-white mb-2">📶 RSSI → Kalman → Distanz (je Anker)</div>
              {anchors.length === 0 ? (
                <p className="text-[11px] font-mono text-slate-500">Keine Anker gesetzt – zuerst in der Live-Ansicht Anker platzieren.</p>
              ) : (
                <div className="space-y-2">
                  {anchors.map((a) => {
                    const s = smoothed[a.id];
                    return (
                      <div key={a.id} className="flex items-center gap-2 text-[11px] font-mono">
                        <span className="text-slate-300 w-28 truncate">{a.id.replace('ANON_', '⚓').slice(0, 12)}…</span>
                        <input
                          className={`${inputCls} max-w-[90px]`}
                          placeholder="RSSI dBm"
                          value={rssiInputs[a.id] ?? ''}
                          onChange={(e) => setRssiInputs((prev) => ({ ...prev, [a.id]: e.target.value }))}
                        />
                        <button className={btnCls} onClick={() => applyRssi(a.id)}>Glätten</button>
                        <span className="text-cyan-200">
                          {s ? `${s.rssi.toFixed(1)} dBm → ${s.distance.toFixed(2)} m` : '–'}
                        </span>
                      </div>
                    );
                  })}
                  <button className={`${btnCls} w-full mt-2`} onClick={computePosition}>
                    ▶ Position berechnen (Trilateration/WCL + EKF)
                  </button>
                  {estimate && (
                    <div className="text-[11px] font-mono text-emerald-200">
                      Ergebnis: ({estimate.x.toFixed(2)}, {estimate.y.toFixed(2)}) m · {estimate.method}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-4">
              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">🎯 Pfadverlust-Kalibrierung (reale Messpunkte)</div>
                <div className="text-[10px] font-mono text-slate-500 mb-2">
                  Aktuell: A = {calibration.a.toFixed(2)} dBm · n = {calibration.n.toFixed(2)} · d₀ = {calibration.d0} m
                </div>
                <div className="grid grid-cols-2 gap-2 mb-2">
                  <div><span className={labelCls}>Distanz (m)</span><input className={inputCls} value={calDistance} onChange={(e) => setCalDistance(e.target.value)} /></div>
                  <div><span className={labelCls}>RSSI (dBm)</span><input className={inputCls} value={calRssi} onChange={(e) => setCalRssi(e.target.value)} /></div>
                </div>
                <button className={btnCls} onClick={addCalibrationPoint}>Messpunkt hinzufügen ({calPoints.length})</button>
              </div>

              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">🧬 Fingerprinting (persistierte Datenbank)</div>
                <div className="grid grid-cols-2 gap-2 mb-2">
                  <div><span className={labelCls}>Position X</span><input className={inputCls} value={fpX} onChange={(e) => setFpX(e.target.value)} /></div>
                  <div><span className={labelCls}>Position Y</span><input className={inputCls} value={fpY} onChange={(e) => setFpY(e.target.value)} /></div>
                </div>
                <div className="flex gap-2">
                  <button className={btnCls} onClick={recordFingerprint}>📌 Fingerprint speichern</button>
                  <button className={btnCls} onClick={locateByFingerprint}>🔎 Lokalisieren (k-NN)</button>
                </div>
                <p className="text-[10px] font-mono text-slate-500 mt-2">{fingerprints.length} Fingerabdrücke in der Datenbank.</p>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB: Daten & DSGVO ── */}
        {tab === 'data' && (
          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-4">
              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">🗂️ Session</div>
                <div className="flex gap-2 mb-2">
                  <input className={inputCls} value={sessionName} onChange={(e) => setSessionName(e.target.value)} placeholder="Session-Name" />
                  <button className={btnCls} onClick={() => { ensureSession(); setMessage('✅ Session aktiv.'); }}>➕ Starten</button>
                  {currentSession && currentSession.status === 'active' && (
                    <button
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-700 text-white hover:brightness-110 transition"
                      onClick={() => { store.completeSession(currentSession.id); setMessage('✅ Session abgeschlossen.'); }}
                    >
                      ✔ Abschließen
                    </button>
                  )}
                </div>
                <div className="text-[11px] font-mono text-slate-300 space-y-1">
                  {sessions.slice(-5).reverse().map((s) => (
                    <div key={s.id}>
                      <span className="text-cyan-200">{s.name}</span> · {s.status} · {s.voxelCount} Voxel · {new Date(s.startTime).toLocaleString()}
                    </div>
                  ))}
                </div>
              </div>

              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">📸 Checkpoints & Integrität</div>
                <div className="flex gap-2 mb-2">
                  <button
                    className={btnCls}
                    disabled={!sessionId}
                    onClick={() => {
                      if (!sessionId) return;
                      void store.createCheckpoint(sessionId).then(() => setMessage('✅ Checkpoint erstellt (SHA-256-Prüfsumme).'));
                    }}
                  >
                    Checkpoint erstellen
                  </button>
                  <button
                    className={btnCls}
                    disabled={!sessionId}
                    onClick={() => {
                      if (!sessionId) return;
                      void store.verifyIntegrity(sessionId).then((r) => setMessage(`${r.ok ? '✅' : '❌'} ${r.detail}`));
                    }}
                  >
                    Integrität prüfen
                  </button>
                </div>
                <p className="text-[10px] font-mono text-slate-500">{checkpoints.length} Checkpoints für diese Session.</p>
              </div>

              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">🧹 Retention</div>
                <button
                  className={btnCls}
                  onClick={() => {
                    const r = store.applyRetention();
                    setMessage(`✅ Retention: ${r.deletedSessions.length} Sessions / ${r.deletedVoxels} Voxel entfernt (Policy: ${store.getRetentionPolicy().maxAgeDays} Tage).`);
                  }}
                >
                  Retention jetzt anwenden
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">📤 Export (personenbereinigt)</div>
                <div className="flex gap-2">
                  <select className={inputCls} value={exportFormat} onChange={(e) => setExportFormat(e.target.value)}>
                    <option value="ply">PLY (ASCII)</option>
                    <option value="obj">OBJ</option>
                    <option value="stl">STL (ASCII)</option>
                    <option value="gltf">GLTF 2.0 (JSON)</option>
                    <option value="ifc">IFC (native-only)</option>
                  </select>
                  <button className={btnCls} onClick={runExport}>⬇ Exportieren</button>
                </div>
              </div>

              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">🔒 DSGVO (Art. 15 / Art. 17)</div>
                <div className="flex gap-2">
                  <button
                    className={btnCls}
                    disabled={!sessionId}
                    onClick={() => {
                      if (!sessionId) return;
                      download(`gdpr-auskunft_${sessionId.slice(0, 8)}.json`, 'application/json', JSON.stringify(store.exportSessionData(sessionId), null, 2));
                      setMessage('✅ DSGVO-Auskunft exportiert (alle gespeicherten Daten der Session).');
                    }}
                  >
                    Auskunft (Art. 15)
                  </button>
                  <button
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-800 text-white hover:brightness-110 transition disabled:opacity-50"
                    disabled={!sessionId}
                    onClick={() => {
                      if (!sessionId) return;
                      store.deleteSessionData(sessionId);
                      setMessage('✅ Session-Daten vollständig gelöscht (Art. 17). Audit-Nachweis bleibt erhalten.');
                    }}
                  >
                    Löschung (Art. 17)
                  </button>
                </div>
                <p className="text-[10px] font-mono text-slate-500 mt-2">
                  Personen-/Tierdaten werden prinzipiell nicht gespeichert · Geräte-Kennungen SHA-256-gehasht · Positionen auf 10 cm granularisiert.
                </p>
              </div>

              <div className="glass-card p-4">
                <div className="text-xs font-black text-white mb-2">🧾 Audit (letzte Aktionen)</div>
                {audit.length === 0 ? (
                  <p className="text-[11px] font-mono text-slate-500">Noch keine Aktionen.</p>
                ) : (
                  <div className="space-y-1">
                    {audit.map((a, i) => (
                      <div key={i} className="text-[10px] font-mono text-slate-300">
                        {new Date(a.time).toLocaleTimeString()} · <b className="text-cyan-200">{a.action}</b> · {a.objectType}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="text-[10px] font-mono text-slate-500">
          88P3dKart · Kalman/Hampel · Trilateration/WCL/k-NN · EKF+Partikel · Konsens-Sync · SHA-256 · SQLite-Schema als Web-Persistenz
        </div>
      </div>
    </div>
  );
}
