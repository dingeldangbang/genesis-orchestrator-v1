/**
 * UHAL AgentDock Panel – Werkstatt-Konsole (reale Funktionen).
 *
 * Keine Mocks/Demos: Web Bluetooth/WebUSB/Netzwerk werden real genutzt,
 * Operator-Messwerte werden als echte Eingaben verarbeitet, Tokens/
 * Audit/Kalibrierung/Backups werden echt persistiert. Was native
 * Hardware erfordert (CAN, ADB, mDNS, HV-Messung), meldet die
 * tatsächliche Anforderung statt Simulationsdaten.
 */
import { useMemo, useState } from 'react';
import {
  HV_CHECKLIST_ITEMS,
  getAgentDock,
  tokenStore,
  auditLog,
  backupStore,
} from '../lib/agentdock';

type WorkflowKey = 'battery_diagnose' | 'hv_safety_check' | 'factory_reset' | 'calibration';
type RunStatus = 'idle' | 'running' | 'completed' | 'failed';

const VEHICLES = ['CT45P-001', 'CT45P-002', 'CT45P-003'];

const WORKFLOWS: Array<{ key: WorkflowKey; label: string }> = [
  { key: 'battery_diagnose', label: '🔋 Batterie-Diagnose' },
  { key: 'hv_safety_check', label: '⚡ HV-Sicherheitscheck' },
  { key: 'factory_reset', label: '🔄 Factory Reset' },
  { key: 'calibration', label: '🎯 Kalibrierung' },
];

interface QuickResult {
  tool: string;
  success: boolean;
  error?: string;
  raw: any;
}

function download(filename: string, mimeType: string, content: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function numOrNull(v: string): number | null {
  if (v.trim() === '') return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export default function UhalAgentDockPanel({ onClose }: { onClose: () => void }) {
  const dock = useMemo(() => getAgentDock(), []);
  const caps = useMemo(() => dock.capabilities(), [dock]);

  const [vehicle, setVehicle] = useState(VEHICLES[0]);
  const [workflow, setWorkflow] = useState<WorkflowKey>('battery_diagnose');
  const [status, setStatus] = useState<RunStatus>('idle');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [quickResults, setQuickResults] = useState<QuickResult[]>([]);
  const [quickBusy, setQuickBusy] = useState<string | null>(null);

  // Batterie: manuelle Operator-Messwerte (real, wenn kein BLE-BMS erreichbar)
  const [bmsVoltage, setBmsVoltage] = useState('');
  const [bmsCurrent, setBmsCurrent] = useState('');
  const [bmsSoc, setBmsSoc] = useState('');
  const [bmsTemp, setBmsTemp] = useState('');
  const [bmsCapRated, setBmsCapRated] = useState('');
  const [bmsCapMeasured, setBmsCapMeasured] = useState('');
  const [bmsCells, setBmsCells] = useState('');

  // HV: Operator-Messwerte + echte Bestätigungen
  const [hvVoltage, setHvVoltage] = useState('');
  const [hvResistance, setHvResistance] = useState('');
  const [confirmations, setConfirmations] = useState<string[]>([]);

  // Factory Reset: echter Token-Store
  const [tokenInput, setTokenInput] = useState('');
  const [tokenLevel, setTokenLevel] = useState('3');
  const [tokenLabel, setTokenLabel] = useState('');
  const [runToken, setRunToken] = useState('');
  const [tokensVersion, setTokensVersion] = useState(0);

  // Kalibrierung: realer Messwert + Referenz-Erfassung
  const [calMeasured, setCalMeasured] = useState('');
  const [calCaptureReference, setCalCaptureReference] = useState(false);

  const [showAudit, setShowAudit] = useState(false);

  function buildWorkflowParameters(): Record<string, any> {
    const params: Record<string, any> = { vehicleId: vehicle };
    if (workflow === 'battery_diagnose') {
      const manual: Record<string, any> = {};
      const v = numOrNull(bmsVoltage);
      if (v !== null) manual.voltage = v;
      const c = numOrNull(bmsCurrent);
      if (c !== null) manual.current = c;
      const soc = numOrNull(bmsSoc);
      if (soc !== null) manual.soc = soc;
      const t = numOrNull(bmsTemp);
      if (t !== null) manual.temperature = t;
      const cr = numOrNull(bmsCapRated);
      if (cr !== null) manual.capacityRated = cr;
      const cm = numOrNull(bmsCapMeasured);
      if (cm !== null) manual.capacityMeasured = cm;
      const cells = bmsCells
        .split(/[,;\s]+/)
        .map((s) => Number(s.replace(',', '.')))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (cells.length > 0) manual.cellVoltages = cells;
      if (Object.keys(manual).length > 0) params.manual = manual;
    }
    if (workflow === 'hv_safety_check') {
      const v = numOrNull(hvVoltage);
      if (v !== null) params.voltage = v;
      const r = numOrNull(hvResistance);
      if (r !== null) params.resistance = r;
      params.confirmations = confirmations;
    }
    if (workflow === 'factory_reset') {
      params.token = runToken;
    }
    if (workflow === 'calibration') {
      const m = numOrNull(calMeasured);
      if (m !== null) params.measuredValue = m;
      params.capture = calCaptureReference;
    }
    return params;
  }

  async function runWorkflow() {
    setStatus('running');
    setError(null);
    setResult(null);
    try {
      const session = dock.createSession({ vehicleId: vehicle, metadata: { workflow } });
      setSessionId(session.sessionId);
      const res = await dock.executeWorkflow({
        workflowName: workflow,
        parameters: buildWorkflowParameters(),
      });
      dock.sessions.record(session.sessionId, 'workflow_executed', workflow);
      let evaluation: any = null;
      if ('success' in res && res.success) {
        evaluation = dock.runEvaluation({
          agentId: 'uhal_diagnose',
          evaluationType: workflow,
          parameters: { vehicleId: vehicle },
        });
      }
      setResult({ workflow: res, evaluation });
      setStatus('success' in res && res.success ? 'completed' : 'failed');
      if ('success' in res && !res.success && 'error' in res) {
        setError(String((res as any).error));
      }
    } catch (e) {
      setStatus('failed');
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function runQuickCheck(tool: string, interactive = false) {
    setQuickBusy(tool);
    const res = await dock.executeTool({ toolName: tool, parameters: { interactive } });
    setQuickResults((prev) => [
      { tool, success: res.success, error: res.error, raw: res },
      ...prev.filter((r) => r.tool !== tool),
    ]);
    setQuickBusy(null);
  }

  function saveToken() {
    if (!tokenInput.trim()) return;
    tokenStore.add(tokenInput.trim(), Number(tokenLevel) || 3, tokenLabel.trim() || undefined);
    setTokenInput('');
    setTokenLabel('');
    setTokensVersion((v) => v + 1);
  }

  function toggleConfirmation(id: string) {
    setConfirmations((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  const tokens = tokenStore.list();
  const auditEntries = auditLog.entries().slice(-10).reverse();
  const backups = backupStore.list().slice(-5).reverse();

  const statusMeta: Record<RunStatus, { text: string; color: string }> = {
    idle: { text: 'Bereit', color: 'bg-emerald-500' },
    running: { text: 'Wird ausgeführt…', color: 'bg-amber-400 animate-pulse' },
    completed: { text: 'Abgeschlossen', color: 'bg-emerald-500' },
    failed: { text: 'Fehlgeschlagen', color: 'bg-rose-500' },
  };

  const inputCls =
    'bg-[#020617]/80 border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-400/60 w-full';
  const labelCls = 'text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-1 block';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 md:p-6">
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl bg-gradient-to-b from-[#06120d] to-[#020617] ring-1 ring-emerald-400/20 shadow-2xl shadow-emerald-950/50 p-5 md:p-7 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              🚗 UHAL AgentDock
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-900/60 text-emerald-200 border border-emerald-600/40">
                E-Mobility Werkstatt · real
              </span>
            </h2>
            <p className="text-[11px] font-mono text-slate-400 mt-1">
              Honeywell CT45P-X0N · Android 11 · keine Simulationen
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Schließen"
            className="px-3 py-1.5 rounded-full text-xs font-bold bg-white/10 text-slate-200 hover:bg-white/20 transition"
          >
            ✕
          </button>
        </div>

        {/* Capabilities (echt erkannt) */}
        <div className="glass-card p-4">
          <div className="text-xs font-black text-white mb-2">Plattform-Fähigkeiten (echte Erkennung)</div>
          <div className="flex flex-wrap gap-2 text-[10px] font-mono">
            {[
              { label: 'Laufzeit', ok: true, value: caps.runtime },
              { label: 'Web Bluetooth', ok: caps.webBluetooth },
              { label: 'WebUSB', ok: caps.webUsb },
              { label: 'WebNFC', ok: caps.webNfc },
              { label: 'Network-API', ok: caps.networkInformation },
              { label: 'Storage', ok: caps.storage },
              { label: 'Secure Context', ok: caps.secureContext },
            ].map((c) => (
              <span
                key={c.label}
                className={`px-2.5 py-1 rounded-full border ${
                  c.ok
                    ? 'bg-emerald-950/60 text-emerald-200 border-emerald-700/40'
                    : 'bg-rose-950/50 text-rose-200 border-rose-700/40'
                }`}
              >
                {c.ok ? '✔' : '✘'} {c.label}
                {'value' in c && c.value ? `: ${c.value}` : ''}
              </span>
            ))}
          </div>
          <p className="text-[10px] font-mono text-slate-500 mt-2">
            Nicht verfügbare Zugriffe melden echte Anforderungen (native UHAL-Brücke
            com.uhal.hardware) statt Simulationsdaten.
          </p>
        </div>

        {/* Status */}
        <div className="glass-card p-4 flex items-center gap-3 text-xs">
          <span className={`w-3 h-3 rounded-full ${statusMeta[status].color}`} />
          <span className="font-bold text-white">{statusMeta[status].text}</span>
          <span className="flex-1" />
          {sessionId && (
            <span className="font-mono text-slate-400">
              Session: <b className="text-emerald-200">{sessionId.slice(0, 14)}…</b>
            </span>
          )}
        </div>

        {/* Fahrzeug */}
        <div className="glass-card p-4">
          <div className="text-sm font-black text-white mb-2">🚗 Fahrzeug auswählen</div>
          <div className="flex flex-wrap gap-2">
            {VEHICLES.map((v) => (
              <button
                key={v}
                onClick={() => setVehicle(v)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold ring-1 transition ${
                  vehicle === v
                    ? 'bg-gradient-to-br from-emerald-600 to-teal-700 text-white ring-emerald-300/50 shadow-lg'
                    : 'bg-white/5 text-slate-300 ring-white/10 hover:bg-white/10'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {/* Workflow */}
        <div className="glass-card p-4">
          <div className="text-sm font-black text-white mb-2">⚙️ Workflow auswählen</div>
          <div className="flex flex-wrap gap-2 mb-3">
            {WORKFLOWS.map((w) => (
              <button
                key={w.key}
                onClick={() => setWorkflow(w.key)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold ring-1 transition ${
                  workflow === w.key
                    ? 'bg-gradient-to-br from-emerald-600 to-teal-700 text-white ring-emerald-300/50 shadow-lg'
                    : 'bg-white/5 text-slate-300 ring-white/10 hover:bg-white/10'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          {/* Batterie: Operator-Messwerte */}
          {workflow === 'battery_diagnose' && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div><span className={labelCls}>Spannung (V)</span>
                <input className={inputCls} value={bmsVoltage} onChange={(e) => setBmsVoltage(e.target.value)} placeholder="z. B. 72.5" /></div>
              <div><span className={labelCls}>Strom (A)</span>
                <input className={inputCls} value={bmsCurrent} onChange={(e) => setBmsCurrent(e.target.value)} placeholder="z. B. 45.2" /></div>
              <div><span className={labelCls}>SOC (%)</span>
                <input className={inputCls} value={bmsSoc} onChange={(e) => setBmsSoc(e.target.value)} placeholder="z. B. 78.5" /></div>
              <div><span className={labelCls}>Temperatur (°C)</span>
                <input className={inputCls} value={bmsTemp} onChange={(e) => setBmsTemp(e.target.value)} placeholder="z. B. 32.4" /></div>
              <div><span className={labelCls}>Kapazität Soll (Ah)</span>
                <input className={inputCls} value={bmsCapRated} onChange={(e) => setBmsCapRated(e.target.value)} placeholder="z. B. 100" /></div>
              <div><span className={labelCls}>Kapazität Ist (Ah)</span>
                <input className={inputCls} value={bmsCapMeasured} onChange={(e) => setBmsCapMeasured(e.target.value)} placeholder="z. B. 92.3" /></div>
              <div className="col-span-2"><span className={labelCls}>Zellspannungen (V, kommasepariert)</span>
                <input className={inputCls} value={bmsCells} onChange={(e) => setBmsCells(e.target.value)} placeholder="4.12, 4.09, 4.11, 4.08" /></div>
              <p className="col-span-2 md:col-span-4 text-[10px] font-mono text-slate-500">
                Operator-Messwerte (real): ohne Eingabe versucht der Workflow einen echten
                BLE-GATT-Zugriff auf ein gekoppeltes BMS.
              </p>
            </div>
          )}

          {/* HV: Messwerte + echte Checkliste */}
          {workflow === 'hv_safety_check' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><span className={labelCls}>HV-Spannung (V, Multimeter)</span>
                  <input className={inputCls} value={hvVoltage} onChange={(e) => setHvVoltage(e.target.value)} placeholder="z. B. 398.6" /></div>
                <div><span className={labelCls}>Isolation (Ω/V, Messgerät)</span>
                  <input className={inputCls} value={hvResistance} onChange={(e) => setHvResistance(e.target.value)} placeholder="z. B. 1250" /></div>
              </div>
              <div>
                <span className={labelCls}>Sicherheits-Checkliste (Operator-Bestätigung erforderlich)</span>
                <div className="flex flex-col gap-1.5 mt-1">
                  {HV_CHECKLIST_ITEMS.map((item) => (
                    <label key={item.id} className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmations.includes(item.id)}
                        onChange={() => toggleConfirmation(item.id)}
                        className="accent-emerald-500"
                      />
                      {item.label}
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Factory Reset: Token-Eingabe + Token-Verwaltung */}
          {workflow === 'factory_reset' && (
            <div className="space-y-3">
              <div>
                <span className={labelCls}>Werkstatt-Token für diesen Reset</span>
                <input type="password" className={inputCls} value={runToken} onChange={(e) => setRunToken(e.target.value)} placeholder="Token eingeben (Level ≥ 3 erforderlich)" />
              </div>
              <div className="border-t border-white/10 pt-3">
                <span className={labelCls}>Token-Store verwalten (persistiert)</span>
                <div className="flex flex-wrap gap-2 mt-1">
                  <input className={`${inputCls} max-w-[180px]`} value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} placeholder="Neuer Token" />
                  <select className={`${inputCls} max-w-[110px]`} value={tokenLevel} onChange={(e) => setTokenLevel(e.target.value)}>
                    <option value="1">Level 1</option>
                    <option value="2">Level 2</option>
                    <option value="3">Level 3</option>
                    <option value="4">Level 4</option>
                  </select>
                  <input className={`${inputCls} max-w-[160px]`} value={tokenLabel} onChange={(e) => setTokenLabel(e.target.value)} placeholder="Label (optional)" />
                  <button onClick={saveToken} className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-700 text-white hover:brightness-110 transition">
                    ➕ Speichern
                  </button>
                </div>
                <div className="mt-2 flex flex-col gap-1" key={tokensVersion}>
                  {tokens.length === 0 ? (
                    <span className="text-[10px] font-mono text-slate-500">Keine Tokens registriert – Factory Reset schlägt ohne gültigen Token fehl.</span>
                  ) : (
                    tokens.map((t) => (
                      <div key={t.token} className="flex items-center gap-2 text-[11px] font-mono bg-[#020617]/70 border border-white/5 rounded-xl px-3 py-1.5">
                        <span className="text-emerald-200">•••{t.token.slice(-4)}</span>
                        <span className="text-slate-400">Level {t.level}</span>
                        {t.label && <span className="text-slate-500">{t.label}</span>}
                        <button
                          onClick={() => {
                            tokenStore.remove(t.token);
                            setTokensVersion((v) => v + 1);
                          }}
                          className="ml-auto text-rose-300 hover:text-rose-200"
                        >
                          löschen
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Kalibrierung: Messwert + Referenz */}
          {workflow === 'calibration' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
              <div>
                <span className={labelCls}>Messwert (real)</span>
                <input className={inputCls} value={calMeasured} onChange={(e) => setCalMeasured(e.target.value)} placeholder="z. B. 1.004" />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer pb-2">
                <input
                  type="checkbox"
                  checked={calCaptureReference}
                  onChange={(e) => setCalCaptureReference(e.target.checked)}
                  className="accent-emerald-500"
                />
                Diesen Wert als neue Referenz speichern
              </label>
            </div>
          )}
        </div>

        {/* Start */}
        <button
          onClick={() => void runWorkflow()}
          disabled={status === 'running'}
          className={`w-full py-3 rounded-2xl text-sm font-extrabold text-white shadow-xl transition ${
            status === 'running'
              ? 'bg-slate-700 cursor-wait'
              : 'bg-gradient-to-br from-emerald-600 to-teal-700 hover:brightness-110'
          }`}
        >
          {status === 'running' ? '⏳ Wird ausgeführt…' : `▶ Workflow starten (${vehicle})`}
        </button>

        {/* Fehler */}
        {error && (
          <div className="rounded-2xl border border-rose-700/40 bg-rose-950/40 p-4 text-xs text-rose-200 font-mono">
            ❌ Fehler: {error}
          </div>
        )}

        {/* Ergebnis */}
        {result && (
          <div className="glass-card p-4">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-sm font-black text-emerald-200">✅ Ergebnis & Evaluierung</span>
              {result?.workflow?.results &&
                Object.entries(result.workflow.results as Record<string, any>).map(([stepId, r]) => {
                  const data = (r as any)?.data;
                  const report = data?.content && data?.mimeType;
                  const backup = data?.download?.json;
                  return (
                    <span key={stepId} className="flex gap-1.5">
                      {report && (
                        <button
                          onClick={() =>
                            download(
                              `uhal-report-${stepId}.${data.format === 'json' ? 'json' : 'html'}`,
                              data.mimeType,
                              data.content,
                            )
                          }
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-800/70 text-cyan-100 hover:brightness-110"
                        >
                          ⬇ Report {stepId}
                        </button>
                      )}
                      {backup && (
                        <button
                          onClick={() => download(`uhal-backup-${data.id}.json`, 'application/json', data.download.json)}
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-800/70 text-violet-100 hover:brightness-110"
                        >
                          ⬇ Backup {stepId}
                        </button>
                      )}
                    </span>
                  );
                })}
            </div>
            <pre className="bg-[#020617] rounded-xl border border-white/5 p-3 text-[10px] leading-relaxed font-mono text-slate-300 overflow-x-auto max-h-72 whitespace-pre-wrap break-words">
              {JSON.stringify(result, null, 2)}
            </pre>
          </div>
        )}

        {/* Hardware-/Netzwerk-Quick-Checks (real) */}
        <div className="glass-card p-4">
          <div className="text-sm font-black text-white mb-2">🔧 Hardware- & Netzwerk-Checks (real)</div>
          <div className="flex flex-wrap gap-2 mb-3">
            <button onClick={() => void runQuickCheck('ble_scan')} disabled={quickBusy !== null}
              className="px-3 py-1.5 rounded-full text-xs font-bold bg-white/5 text-slate-200 ring-1 ring-white/10 hover:bg-white/10 transition disabled:opacity-50">
              📡 BLE-Geräte {quickBusy === 'ble_scan' ? '…' : ''}
            </button>
            <button onClick={() => void runQuickCheck('ble_scan', true)} disabled={quickBusy !== null}
              className="px-3 py-1.5 rounded-full text-xs font-bold bg-white/5 text-slate-200 ring-1 ring-white/10 hover:bg-white/10 transition disabled:opacity-50">
              📡 BLE koppeln (Dialog)
            </button>
            <button onClick={() => void runQuickCheck('usb_list')} disabled={quickBusy !== null}
              className="px-3 py-1.5 rounded-full text-xs font-bold bg-white/5 text-slate-200 ring-1 ring-white/10 hover:bg-white/10 transition disabled:opacity-50">
              🔌 USB-Geräte
            </button>
            <button onClick={() => void runQuickCheck('wifi_scan')} disabled={quickBusy !== null}
              className="px-3 py-1.5 rounded-full text-xs font-bold bg-white/5 text-slate-200 ring-1 ring-white/10 hover:bg-white/10 transition disabled:opacity-50">
              📶 Netzwerkstatus
            </button>
            <button onClick={() => void runQuickCheck('mdns_discover')} disabled={quickBusy !== null}
              className="px-3 py-1.5 rounded-full text-xs font-bold bg-white/5 text-slate-200 ring-1 ring-white/10 hover:bg-white/10 transition disabled:opacity-50">
              🔎 mDNS
            </button>
          </div>
          {quickResults.length > 0 && (
            <div className="flex flex-col gap-2">
              {quickResults.map((r) => (
                <div key={r.tool} className="text-[11px] font-mono bg-[#020617]/70 border border-white/5 rounded-xl px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className={r.success ? 'text-emerald-300' : 'text-rose-300'}>{r.success ? '✔' : '✘'}</span>
                    <span className="text-slate-200 font-bold">{r.tool}</span>
                    {!r.success && r.error && <span className="text-rose-200/80 truncate">{r.error}</span>}
                    <details className="ml-auto">
                      <summary className="cursor-pointer text-slate-500 hover:text-slate-300 select-none">JSON</summary>
                      <pre className="mt-2 max-h-40 overflow-auto text-[10px] text-slate-400 whitespace-pre-wrap break-words">
                        {JSON.stringify(r.raw, null, 2)}
                      </pre>
                    </details>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Audit & Backups (persistiert) */}
        <div className="glass-card p-4">
          <button
            onClick={() => setShowAudit((v) => !v)}
            className="text-sm font-black text-white flex items-center gap-2"
          >
            🧾 Audit-Log & Backups (persistiert)
            <span className="text-[10px] font-mono text-slate-400">{showAudit ? '▲ ausblenden' : '▼ anzeigen'}</span>
          </button>
          {showAudit && (
            <div className="mt-3 space-y-2">
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Letzte Audit-Einträge</div>
              {auditEntries.length === 0 ? (
                <div className="text-[11px] font-mono text-slate-500">Noch keine Einträge.</div>
              ) : (
                auditEntries.map((a, i) => (
                  <div key={i} className="text-[10px] font-mono text-slate-300 bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-1.5">
                    <span className="text-slate-500">{a.time}</span> · <b className="text-emerald-200">{a.action}</b> · {a.detail}
                  </div>
                ))
              )}
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide mt-2">Backups</div>
              {backups.length === 0 ? (
                <div className="text-[11px] font-mono text-slate-500">Noch keine Backups (Factory-Reset-Workflow erstellt eines).</div>
              ) : (
                backups.map((b) => (
                  <div key={b.id} className="flex items-center gap-2 text-[10px] font-mono text-slate-300 bg-[#020617]/70 border border-white/5 rounded-lg px-2.5 py-1.5">
                    <span className="text-violet-200">{b.id}</span>
                    <span className="text-slate-500">{b.createdAt}</span>
                    <span className="text-slate-400">{(b.sizeBytes / 1024).toFixed(1)} KB</span>
                    <button
                      onClick={() => {
                        const loaded = backupStore.load(b.id);
                        if (loaded) download(`${b.id}.json`, 'application/json', loaded.json);
                      }}
                      className="ml-auto text-cyan-300 hover:text-cyan-200"
                    >
                      ⬇ laden
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer: Registrierung */}
        <div className="text-[10px] font-mono text-slate-500 leading-relaxed">
          Nodes: uhal_hardware · uhal_diagnose · uhal_workshop&nbsp;|&nbsp; Tools:{' '}
          {dock.toolRegistry.list().length} registriert&nbsp;|&nbsp; Workflows:{' '}
          {dock.workflows.listWorkflows().join(', ')}
        </div>
      </div>
    </div>
  );
}
