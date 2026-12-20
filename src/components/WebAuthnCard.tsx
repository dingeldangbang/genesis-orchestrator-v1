import { useCallback, useEffect, useState } from 'react';
import { getAuthToken } from '../lib/platform/authToken';
import { enrollWebAuthnCredential, listWebAuthnCredentials, requestWebAuthnGrant, webAuthnSupported, type WebAuthnCredentialInfo } from '../lib/platform/webauthn';

export default function WebAuthnCard() {
  const [supported] = useState(webAuthnSupported());
  const [credentials, setCredentials] = useState<WebAuthnCredentialInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const hasToken = Boolean(getAuthToken());
  const reload = useCallback(async () => {
    if (!hasToken) { setCredentials([]); return; }
    try { setCredentials(await listWebAuthnCredentials()); }
    catch (e) { setMessage(e instanceof Error ? e.message : String(e)); }
  }, [hasToken]);
  useEffect(() => { void reload(); }, [reload]);
  const enroll = async () => {
    setBusy(true); setMessage('');
    const result = await enrollWebAuthnCredential();
    if (result.ok) { setMessage('Passkey erfolgreich registriert.'); await reload(); }
    else setMessage(result.error ?? 'Registrierung fehlgeschlagen.');
    setBusy(false);
  };
  const verify = async () => {
    setBusy(true); setMessage('');
    const result = await requestWebAuthnGrant('device.delete');
    setMessage(result.ok ? 'Passkey-Bestätigung erfolgreich; nichtkritische Aktion wurde nicht ausgeführt.' : result.error ?? 'Bestätigung fehlgeschlagen.');
    setBusy(false);
  };
  return <section className="rounded-2xl bg-slate-900/60 border border-white/10 p-4 space-y-3" aria-label="Passkey-Verwaltung">
    <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-bold text-white">🔑 Sicherheitsschlüssel (Passkey)</h3><span className="text-xs text-slate-300">{supported?'HTTPS / WebAuthn verfügbar':'WebAuthn nicht verfügbar'}</span></div>
    {!hasToken ? <p className="text-xs text-slate-400">Melde dich zuerst am Auth-Server an.</p> : <>
      <p className="text-xs text-slate-300">Registrierte Schlüssel: <b>{credentials.length}</b></p>
      {credentials.map(c=><div key={c.credentialId} className="text-[11px] font-mono text-slate-300">{c.credentialId.slice(0,18)}… · Zähler {c.signCount}</div>)}
      <div className="flex flex-wrap gap-2"><button type="button" disabled={busy||!supported} onClick={()=>void enroll()} className="touch-target flex-1 rounded-xl bg-emerald-700 px-3 py-2.5 text-xs font-bold disabled:opacity-50">Passkey hinzufügen</button><button type="button" disabled={busy} onClick={()=>void verify()} className="touch-target flex-1 rounded-xl bg-white/10 px-3 py-2.5 text-xs font-bold disabled:opacity-50">Bestätigung testen</button></div>
    </>}
    {message && <p role="status" className="text-xs text-cyan-200 break-words">{message}</p>}
  </section>;
}
