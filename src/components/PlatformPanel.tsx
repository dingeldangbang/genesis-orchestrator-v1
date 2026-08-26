/**
 * 🔌 Dienste — automatische Erkennung der nötigen Plattform-Dienste.
 *
 * Die App prüft alle Dienste automatisch (gleicher Ursprung/Gateway oder
 * Standard-Ports) — kein manuelles Port-Konfigurieren. Ehrliche Status:
 * online (mit Latenz) / offline (mit Grund) / im Test.
 */
import { useState } from 'react';
import { PLATFORM_SERVICES } from '../config/services';
import {
  directUrlsForHost,
  getGatewayBase,
  usePlatformServices,
  type ServiceStatus,
} from '../lib/platform/services';

function StatusDot({ s }: { s: ServiceStatus | undefined }) {
  if (!s) return <span className="inline-block w-2.5 h-2.5 rounded-full bg-slate-500" />;
  const cls =
    s.state === 'online'
      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
      : s.state === 'checking'
        ? 'bg-amber-400 animate-pulse'
        : 'bg-rose-500/70';
  return <span className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${cls}`} />;
}

function StateText({ s }: { s: ServiceStatus | undefined }) {
  if (!s) return <span className="text-slate-500">wird geprüft …</span>;
  if (s.state === 'online') return <span className="text-emerald-300">online · {s.latencyMs} ms</span>;
  if (s.state === 'checking') return <span className="text-amber-300">im Test …</span>;
  return <span className="text-rose-300/90">offline · {s.detail}</span>;
}

export default function PlatformPanel({ onClose }: { onClose: () => void }) {
  const { base, changeBase, results, probing, lastCheck, autoRefresh, setAutoRefresh, refresh } =
    usePlatformServices();
  const [baseInput, setBaseInput] = useState(getGatewayBase());
  const onlineCount = PLATFORM_SERVICES.filter((d) => results[d.id]?.state === 'online').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 md:p-6">
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-3xl bg-gradient-to-b from-[#0a1224] to-[#020617] ring-1 ring-cyan-400/20 shadow-2xl shadow-cyan-950/50 p-5 md:p-7 space-y-4">
        {/* Kopf */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-black text-white">🔌 Dienste — automatische Erkennung</div>
            <div className="text-[11px] font-mono text-slate-400 mt-1">
              {onlineCount}/{PLATFORM_SERVICES.length} Dienste erreichbar
              {lastCheck ? ` · letzte Prüfung ${new Date(lastCheck).toLocaleTimeString()}` : ''}
            </div>
          </div>
          <button onClick={onClose} className="px-3 py-1.5 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10 text-xs font-bold">
            Schließen
          </button>
        </div>

        {/* Gateway-Basis */}
        <div className="glass-card p-4 space-y-2">
          <div className="text-xs font-black text-white">Zugang</div>
          <div className="flex gap-1.5">
            <input
              value={baseInput}
              onChange={(e) => setBaseInput(e.target.value)}
              onBlur={() => changeBase(baseInput)}
              onKeyDown={(e) => { if (e.key === 'Enter') changeBase(baseInput); }}
              placeholder="leer = gleicher Ursprung (Dev-Proxy / NGINX-Gateway)"
              spellCheck={false}
              className="flex-1 min-w-0 bg-slate-900/60 border border-slate-700/50 rounded-lg px-3 py-2 text-[12px] font-mono text-slate-200 outline-none focus:border-cyan-400/60"
            />
            <button
              onClick={() => { changeBase(baseInput); void refresh(baseInput.trim().replace(/\/+$/, '')); }}
              disabled={probing}
              className="px-4 py-2 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 text-xs font-bold"
            >
              {probing ? 'Prüfe …' : 'Jetzt prüfen'}
            </button>
          </div>
          <label className="flex items-center gap-2 text-[11px] font-mono text-slate-400 cursor-pointer">
            <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
            automatisch alle 30 s neu prüfen
          </label>
          <div className="text-[11px] font-mono text-slate-500">
            APK-Hinweis: HTTPS-App → HTTP-Port wird als Mixed Content blockiert. Für die APK alle
            Routen hinter dem Gateway (HTTPS, deploy/nginx.conf) betreiben.
          </div>
        </div>

        {/* Dienste-Liste */}
        <div className="space-y-2">
          {PLATFORM_SERVICES.map((def) => {
            const s = results[def.id];
            return (
              <div key={def.id} className="glass-card p-3.5 flex items-center gap-3">
                <StatusDot s={s} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <span>{def.icon}</span> {def.label}
                    <span className="text-[10px] font-mono text-slate-500">Port {def.directPort}</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 truncate">{def.description}</div>
                  <div className="text-[10px] font-mono text-slate-500 truncate" title={s?.url}>
                    {s?.url || (base ? `${base}${def.gatewayPath}` : def.gatewayPath)}
                  </div>
                </div>
                <div className="text-[11px] font-mono shrink-0"><StateText s={s} /></div>
              </div>
            );
          })}
        </div>

        {/* Direkt-Ports (Info) */}
        <div className="glass-card p-4">
          <div className="text-xs font-black text-white mb-2">Direkt-Ports (ohne Gateway, Dev/Host-Netz)</div>
          <div className="grid md:grid-cols-2 gap-x-6 gap-y-1 text-[11px] font-mono text-slate-400">
            {PLATFORM_SERVICES.map((def) => (
              <div key={def.id} className="flex justify-between gap-2">
                <span className="text-slate-500">{def.icon} {def.label}</span>
                <span className="text-cyan-300/80">:{def.directPort}{def.directPath}</span>
              </div>
            ))}
          </div>
          {base && (
            <div className="mt-2 text-[10px] font-mono text-slate-500">
              Gateway-Basis aktiv: {directUrlsForHost(base).auth.split('/api')[0]} — Direkt-URLs: {directUrlsForHost(base).auth}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}


