import { useState, useEffect, useCallback } from 'react';
import { Radio, Settings, Play, Pause } from 'lucide-react';
import { fleetMesh } from '../lib/fleet/meshSingleton';
import type { MeshNode } from '../lib/fleet';

/**
 * Mesh Client Control — arbeitet auf der echten, app-weiten Mesh-Engine
 * (fleetMesh). Angezeigt werden nur real registrierte Knoten (JOIN_ME)
 * und reale wartende Nachrichten; der Dienst führt echtes TTL-Pruning
 * durch. Ohne Knoten bleibt die Ansicht ehrlich leer.
 */
export default function MeshControl() {
  const [running, setRunning] = useState(false);
  const [nodes, setNodes] = useState<Array<MeshNode & { online: boolean }>>([]);
  const [pending, setPending] = useState(0);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setNodes(fleetMesh.listNodes());
    setPending(fleetMesh.pendingCount());
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Echter Mesh-Dienst: TTL-Pruning + Refresh alle 5 s, solange aktiv
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      fleetMesh.pruneExpired();
      refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [running, refresh]);

  const strategy = fleetMesh.config.strategy;

  return (
    <div className="glass-card p-5 relative overflow-hidden ring-gradient">
      <div className="absolute -top-10 -left-10 w-40 h-40 bg-violet-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-black text-white flex items-center gap-2"><Radio className="w-4 h-4 text-violet-300" /> Mesh Client Control</h3>
        <button onClick={() => setRunning(!running)} className={`flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1.5 rounded-lg shadow transition ${running ? 'bg-rose-600 text-white hover:bg-rose-500' : 'bg-violet-600 text-white hover:bg-violet-500'}`}>
          {running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}{running ? 'Pause' : 'Start'}
        </button>
      </div>

      {nodes.length === 0 ? (
        <div className="rounded-2xl p-4 border border-white/5 bg-[#060f2a]/50 text-xs font-mono text-slate-400">
          Keine Mesh-Knoten registriert — es werden keine Demo-Knoten angezeigt.
          Knoten treten über JOIN_ME bei (Flotte-Panel → Plug-and-Play-Mesh).
        </div>
      ) : (
        <div className="grid md:grid-cols-3 gap-3 mb-4">
          {nodes.map(n => (
            <button key={n.id} onClick={() => setSelectedNode(n.id)} className={`text-left rounded-2xl p-3 border transition-all ${selectedNode === n.id ? 'bg-violet-950/50 border-violet-400/60 ring-1 ring-violet-300/30 scale-[1.03]' : 'bg-[#060f2a]/50 border-white/5 hover:border-white/15'}`}>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-extrabold text-violet-300">{n.name}</span>
                <span className={`w-2 h-2 rounded-full shadow-sm ${n.online ? 'bg-violet-400 shadow-violet-900/50' : 'bg-slate-600'}`} />
              </div>
              <div className="text-sm font-black text-white leading-none">{n.id}</div>
              <div className="text-[10px] font-mono text-slate-400 mt-1">Hops <b className="text-violet-200">{n.hops}</b> · {n.online ? 'online' : 'offline'}</div>
              <div className="text-[10px] font-mono text-slate-600 mt-0.5">{new Date(n.lastSeen).toLocaleTimeString('de-DE')}</div>
            </button>
          ))}
        </div>
      )}

      <div className="rounded-xl p-3 bg-[#060f2a]/60 border border-white/5 font-mono text-xs text-slate-300">
        <div className="flex items-center gap-2 mb-2"><Settings className="w-3 h-3 text-violet-300" /> Mesh-Status (real)</div>
        <div className="flex gap-4 text-[10px] text-slate-400 flex-wrap">
          <span>Knoten: <b className="text-white">{nodes.length}</b></span>
          <span>Online: <b className="text-emerald-300">{nodes.filter(n => n.online).length}</b></span>
          <span>Wartende Nachrichten: <b className="text-amber-200">{pending}</b></span>
          <span>Strategie: <b className="text-violet-200">{strategy}</b></span>
          <span>Dienst: <b className="text-amber-200">{running ? 'Läuft (TTL-Pruning)' : 'Gestoppt'}</b></span>
        </div>
        {selectedNode && (
          <div className="mt-2 flex gap-2 items-center">
            <button
              onClick={() => {
                const delivered = fleetMesh.deliverPending(selectedNode);
                refresh();
                if (delivered.length === 0) return;
              }}
              className="text-[10px] font-extrabold px-2 py-1 rounded-md bg-violet-600 text-white hover:bg-violet-500 transition"
            >
              Store-and-Forward an „{selectedNode}" zustellen
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
