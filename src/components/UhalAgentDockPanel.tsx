/**
 * UHAL AgentDock Panel – Werkstatt-Konsole für AgentDock × UHAL Automotive OS.
 *
 * Fahrzeugauswahl (Honeywell CT45P-X0N Flotte), Workflow-Steuerung
 * (Batterie-Diagnose, HV-Safety, Factory Reset, Kalibrierung),
 * Hardware-/Netzwerk-Quick-Checks (BLE, USB, WiFi, mDNS) und
 * Session-/Evaluations-Anzeige. Offline-fähig: die Engine läuft
 * deterministisch im WebView (Configurable Determinism).
 */
import { useMemo, useState } from 'react';
import { getAgentDock } from '../lib/agentdock';

type WorkflowKey = 'battery_diagnose' | 'hv_safety_check' | 'factory_reset' | 'calibration';
type RunStatus = 'idle' | 'running' | 'completed' | 'failed';

const VEHICLES = ['CT45P-001', 'CT45P-002', 'CT45P-003'];

const WORKFLOWS: Array<{ key: WorkflowKey; label: string }> = [
  { key: 'battery_diagnose', label: '🔋 Batterie-Diagnose' },
  { key: 'hv_safety_check', label: '⚡ HV-Sicherheitscheck' },
  { key: 'factory_reset', label: '🔄 Factory Reset' },
  { key: 'calibration', label: '🎯 Kalibrierung' },
];

const QUICK_CHECKS: Array<{ tool: string; label: string }> = [
  { tool: 'ble_scan', label: '📡 BLE-Scan' },
  { tool: 'usb_list', label: '🔌 USB-Geräte' },
  { tool: 'wifi_scan', label: '📶 WiFi-Scan' },
  { tool: 'mdns_discover', label: '🔎 mDNS-Dienste' },
];

interface QuickResult {
  tool: string;
  success: boolean;
  count?: number;
  raw: any;
}

function summarizeQuick(tool: string, data: any): number | undefined {
  if (!data) return undefined;
  if (tool === 'ble_scan') return data.count ?? data.devices?.length;
  if (tool === 'usb_list') return data.count ?? data.devices?.length;
  if (tool === 'wifi_scan') return data.count ?? data.networks?.length;
  if (tool === 'mdns_discover') return data.count ?? data.services?.length;
  return undefined;
}

export default function UhalAgentDockPanel({ onClose }: { onClose: () => void }) {
  const dock = useMemo(() => getAgentDock(), []);
  const [vehicle, setVehicle] = useState(VEHICLES[0]);
  const [workflow, setWorkflow] = useState<WorkflowKey>('battery_diagnose');
  const [status, setStatus] = useState<RunStatus>('idle');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [quickResults, setQuickResults] = useState<QuickResult[]>([]);
  const [quickBusy, setQuickBusy] = useState<string | null>(null);

  async function runWorkflow() {
    setStatus('running');
    setError(null);
    setResult(null);
    try {
      const session = dock.createSession({ vehicleId: vehicle, metadata: { workflow } });
      setSessionId(session.sessionId);
      const res = await dock.executeWorkflow({
        workflowName: workflow,
        parameters: { vehicleId: vehicle, token: 'WS-TOKEN-L3' },
      });
      dock.sessions.record(session.sessionId, 'workflow_executed', workflow);
      const evaluation = dock.runEvaluation({
        agentId: 'uhal_diagnose',
        evaluationType: workflow,
        parameters: { vehicleId: vehicle },
      });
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

  async function runQuickCheck(tool: string) {
    setQuickBusy(tool);
    const res = await dock.executeTool({ toolName: tool, parameters: {} });
    setQuickResults((prev) => [
      { tool, success: res.success, count: summarizeQuick(tool, res.data), raw: res },
      ...prev.filter((r) => r.tool !== tool),
    ]);
    setQuickBusy(null);
  }

  const statusMeta: Record<RunStatus, { text: string; color: string }> = {
    idle: { text: 'Bereit', color: 'bg-emerald-500' },
    running: { text: 'Wird ausgeführt…', color: 'bg-amber-400 animate-pulse' },
    completed: { text: 'Abgeschlossen', color: 'bg-emerald-500' },
    failed: { text: 'Fehlgeschlagen', color: 'bg-rose-500' },
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 md:p-6">
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl bg-gradient-to-b from-[#06120d] to-[#020617] ring-1 ring-emerald-400/20 shadow-2xl shadow-emerald-950/50 p-5 md:p-7 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              🚗 UHAL AgentDock
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-900/60 text-emerald-200 border border-emerald-600/40">
                E-Mobility Werkstatt
              </span>
            </h2>
            <p className="text-[11px] font-mono text-slate-400 mt-1">
              Honeywell CT45P-X0N · Android 11 · AgentDock Core (deterministisch, offline)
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
          <div className="flex flex-wrap gap-2">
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
          {status === 'running'
            ? '⏳ Wird ausgeführt…'
            : `▶ Workflow starten (${vehicle})`}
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
            <div className="text-sm font-black text-emerald-200 mb-2">✅ Ergebnis & Evaluierung</div>
            <pre className="bg-[#020617] rounded-xl border border-white/5 p-3 text-[10px] leading-relaxed font-mono text-slate-300 overflow-x-auto max-h-72 whitespace-pre-wrap break-words">
              {JSON.stringify(result, null, 2)}
            </pre>
          </div>
        )}

        {/* Hardware-/Netzwerk-Quick-Checks */}
        <div className="glass-card p-4">
          <div className="text-sm font-black text-white mb-2">🔧 Hardware- & Netzwerk-Checks</div>
          <div className="flex flex-wrap gap-2 mb-3">
            {QUICK_CHECKS.map((q) => (
              <button
                key={q.tool}
                onClick={() => void runQuickCheck(q.tool)}
                disabled={quickBusy !== null}
                className="px-3 py-1.5 rounded-full text-xs font-bold bg-white/5 text-slate-200 ring-1 ring-white/10 hover:bg-white/10 transition disabled:opacity-50"
              >
                {quickBusy === q.tool ? '⏳' : ''} {q.label}
              </button>
            ))}
          </div>
          {quickResults.length > 0 && (
            <div className="flex flex-col gap-2">
              {quickResults.map((r) => (
                <div
                  key={r.tool}
                  className="flex items-center gap-2 text-[11px] font-mono bg-[#020617]/70 border border-white/5 rounded-xl px-3 py-2"
                >
                  <span className={r.success ? 'text-emerald-300' : 'text-rose-300'}>
                    {r.success ? '✔' : '✘'}
                  </span>
                  <span className="text-slate-200 font-bold">{r.tool}</span>
                  {r.count !== undefined && (
                    <span className="text-cyan-200">{r.count} Einträge</span>
                  )}
                  <details className="ml-auto">
                    <summary className="cursor-pointer text-slate-500 hover:text-slate-300 select-none">
                      JSON
                    </summary>
                    <pre className="mt-2 max-h-40 overflow-auto text-[10px] text-slate-400 whitespace-pre-wrap break-words">
                      {JSON.stringify(r.raw, null, 2)}
                    </pre>
                  </details>
                </div>
              ))}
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
