import { useCallback, useEffect, useState } from 'react';
import { PLATFORM_SERVICES } from '../config/services';
import { checkBackend, type BackendStatus } from '../lib/rollerguard/backendClient';
import { getBackendBase, setBackendBase } from '../config/rollerguardBackend';
import { getGatewayBase, probeAll, setGatewayBase, type ServiceStatus } from '../lib/platform/services';
import { clearAuthToken, getAuthToken, loginAgainstGateway, revokeAuthToken } from '../lib/platform/authToken';
import { Gatekeeper } from '../lib/regulation';
import WebAuthnCard from './WebAuthnCard';

type Tab = 'status' | 'setup' | 'integration' | 'help' | 'guide';
const btn = 'min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-bold';

/** Touch-friendly diagnostics and safe, local-only connection settings. */
export default function SetupWizard({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('status');
  const [gateway, setGateway] = useState(getGatewayBase());
  const [rollerGuard, setRollerGuard] = useState(getBackendBase());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState(getAuthToken());
  const [services, setServices] = useState<Record<string, ServiceStatus>>({});
  const [rg, setRg] = useState<BackendStatus | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async (gw = getGatewayBase(), rb = getBackendBase()) => {
    setBusy(true);
    try {
      const [probes, backend] = await Promise.all([probeAll(gw, 3000), checkBackend(rb, 3000)]);
      setServices(probes); setRg(backend);
    } finally { setBusy(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const save = async () => {
    try {
      const g = setGatewayBase(gateway); const r = setBackendBase(rollerGuard);
      setGateway(g); setRollerGuard(r); setNotice('Adressen gespeichert; prüfe die Verbindungen.'); await refresh(g, r);
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Ungültige Adresse'); }
  };
  const login = async () => {
    setBusy(true); const result = await loginAgainstGateway(gateway, email, password); setBusy(false);
    if (result.ok) { setToken(result.token ?? ''); setPassword(''); setNotice(`Angemeldet${result.role ? ` · Rolle ${result.role}` : ''}.`); }
    else setNotice(`Anmeldung fehlgeschlagen: ${result.error ?? 'Server prüfen'}`);
  };
  const logout = async () => {
    if (!window.confirm('Möchtest du diese Sitzung serverseitig widerrufen?')) return;
    setBusy(true);
    const revoked = await revokeAuthToken(gateway);
    clearAuthToken(); setToken(''); setBusy(false);
    setNotice(revoked ? 'Sitzung serverseitig widerrufen und lokal entfernt.' : 'Lokal abgemeldet; Server-Widerruf konnte nicht bestätigt werden. Token kann bis zum Ablauf gültig bleiben.');
  };
  const exportConfig = () => {
    const blob = new Blob([JSON.stringify({ version: '1.13.0', gatewayBase: gateway, rollerGuardBase: rollerGuard }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'dingelschwing-settings.json'; a.click(); URL.revokeObjectURL(a.href);
  };
  const importConfig = async (file?: File) => {
    if (!file) return;
    try { const d = JSON.parse(await file.text()); const g = setGatewayBase(String(d.gatewayBase ?? '')); const r = setBackendBase(String(d.rollerGuardBase ?? '')); setGateway(g); setRollerGuard(r); setNotice('Einstellungen geladen; Sitzungsschlüssel werden nicht importiert.'); await refresh(g,r); }
    catch { setNotice('Datei konnte nicht gelesen werden.'); }
  };
  const repairUrl = async () => {
    const norm = (v: string) => v.trim().replace(/\/+$/, '');
    const g = setGatewayBase(norm(gateway)); const r = setBackendBase(norm(rollerGuard)); setGateway(g); setRollerGuard(r); setNotice('Adressen bereinigt.'); await refresh(g,r);
  };
  const tabs: [Tab,string][] = [['status','Status'],['setup','Einrichten & Login'],['integration','Verbindungstest'],['help','Hilfe'],['guide','Anleitung']];
  const online = PLATFORM_SERVICES.filter(s => services[s.id]?.state === 'online').length;
  return <div className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm p-2 sm:p-5 flex items-center justify-center" role="dialog" aria-modal="true" aria-label="Setup- und Diagnose-Wizard">
    <section className="w-full max-w-3xl max-h-[95dvh] overflow-y-auto rounded-3xl border border-cyan-400/30 bg-slate-950 text-slate-100 p-4 sm:p-6 space-y-4">
      <header className="flex justify-between gap-3"><div><h2 className="text-xl font-black">🧰 Einrichten & Hilfe</h2><p className="text-sm text-slate-300">Status und Verbindung prüfen; Passwörter werden nicht exportiert.</p></div><button className={`${btn} bg-white/10`} onClick={onClose} aria-label="Schließen">✕</button></header>
      <nav className="flex gap-2 overflow-x-auto">{tabs.map(([id,label])=><button key={id} onClick={()=>setTab(id)} className={`${btn} shrink-0 ${tab===id?'bg-cyan-700':'bg-white/10'}`}>{label}</button>)}</nav>
      {notice && <p role="status" className="rounded-xl bg-cyan-950 p-3 text-sm">{notice}</p>}
      {tab==='status' && <div className="space-y-3"><p>{busy?'Prüfe…':`${online} von ${PLATFORM_SERVICES.length} Plattformdiensten erreichbar`}</p>{PLATFORM_SERVICES.map(s=>{const x=services[s.id];return <div key={s.id} className="rounded-xl bg-white/5 p-3 flex justify-between gap-3"><b>{s.label}</b><span className="text-sm">{x?.state==='online'?'🟢':x?.state==='offline'?'🔴':'⚪'} {x?.detail??'noch nicht geprüft'}</span></div>})}<p className="text-sm">RollerGuard: {rg?.state ?? 'noch nicht geprüft'}{rg?.detail ? ` · ${rg.detail}`:''}</p><p className="text-sm">Geräteeinrichtung: {new Gatekeeper().quickCheck().granted?'freigegeben':'unvollständig – Einrichtung/Standort prüfen'}</p><button className={`${btn} bg-blue-700`} onClick={()=>void refresh()} disabled={busy}>Alles erneut prüfen</button></div>}
      {tab==='setup' && <div className="space-y-4"><label className="block text-sm">Hauptserver-Adresse<input className="mt-1 w-full min-h-[44px] rounded-xl bg-slate-900 p-3" value={gateway} onChange={e=>setGateway(e.target.value)} placeholder="leer = gleicher Ursprung" /></label><label className="block text-sm">RollerGuard-Adresse<input className="mt-1 w-full min-h-[44px] rounded-xl bg-slate-900 p-3" value={rollerGuard} onChange={e=>setRollerGuard(e.target.value)} placeholder="leer = nicht konfiguriert" /></label><button className={`${btn} bg-cyan-700`} onClick={()=>void save()}>Speichern & testen</button><hr className="border-white/10"/><p className="font-bold">Server-Anmeldung {token?'· angemeldet':'· abgemeldet'}</p>{token?<button className={`${btn} bg-rose-700`} onClick={logout}>Abmelden</button>:<div className="space-y-2"><input className="w-full min-h-[44px] rounded-xl bg-slate-900 p-3" type="email" autoComplete="username" placeholder="E-Mail" value={email} onChange={e=>setEmail(e.target.value)}/><input className="w-full min-h-[44px] rounded-xl bg-slate-900 p-3" type="password" autoComplete="current-password" placeholder="Passwort" value={password} onChange={e=>setPassword(e.target.value)}/><button className={`${btn} bg-emerald-700`} disabled={busy} onClick={()=>void login()}>Anmelden</button></div>}<WebAuthnCard /><div className="flex gap-2"><button className={`${btn} bg-white/10`} onClick={exportConfig}>Einstellungen sichern</button><label className={`${btn} bg-white/10 flex items-center cursor-pointer`}>Einstellungen laden<input className="sr-only" type="file" accept="application/json" onChange={e=>{void importConfig(e.target.files?.[0]);e.currentTarget.value='';}}/></label></div></div>}
      {tab==='integration' && <div className="space-y-3"><p>Testet die konfigurierten Gateway-Dienste und RollerGuard-Health-Route. Ein „online“ Status bestätigt Erreichbarkeit, nicht die fachliche Funktion oder Berechtigung.</p><button className={`${btn} bg-blue-700`} onClick={()=>void refresh()} disabled={busy}>Verbindung erneut testen</button>{rg && <p>{rg.state}: {rg.detail}</p>}</div>}
      {tab==='help' && <div className="space-y-3 text-sm"><p><b>Server nicht erreichbar:</b> Adresse und Netzwerk prüfen; HTTPS verwenden, wenn die App über HTTPS läuft.</p><p><b>401 / Sitzung abgelaufen:</b> Abmelden und erneut anmelden.</p><p><b>Alte Ansicht:</b> Browser-App neu laden. Der Cache wird nicht automatisch gelöscht.</p><button className={`${btn} bg-amber-600 text-black`} onClick={()=>void repairUrl()}>Adressen bereinigen & testen</button><button className={`${btn} bg-white/10`} onClick={logout}>Sitzung zurücksetzen</button></div>}
      {tab==='guide' && <div className="space-y-3 text-sm"><p><b>Android:</b> Installiere eine vertrauenswürdige APK, öffne sie und erteile nur benötigte Berechtigungen. Galaxy S10 Duos muss separat auf echter Hardware geprüft werden.</p><p><b>Server:</b> `./setup.sh --status` zeigt erreichbare Dienste; `./setup.sh --doctor --fix` erstellt nur fehlende lokale Grunddateien und überschreibt vorhandene Secrets nicht.</p><p><b>Produktion:</b> FIDO2 aktivieren, HTTPS/RP-ID passend konfigurieren, Admin sicher anlegen. Dieser Client-Wizard ersetzt keine Server- oder Gerätesicherheitsprüfung.</p></div>}
    </section>
  </div>;
}
