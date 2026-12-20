/** Browser WebAuthn bridge for server/app.py FIDO2 enrollment/assertion routes. */
import { getAuthToken } from './authToken';
import { getGatewayBase } from './services';

export interface WebAuthnCredentialInfo { credentialId: string; signCount: number; createdAt: string }
function apiUrl(path: string): string { const b=getGatewayBase().trim().replace(/\/+$/,''); return b ? `${b}${path}` : path; }
function headers(): HeadersInit { const t=getAuthToken(); return {'Content-Type':'application/json', ...(t?{Authorization:`Bearer ${t}`}:{})}; }
function fromB64url(s: string): ArrayBuffer { const x=s.replace(/-/g,'+').replace(/_/g,'/'); const raw=atob(x+'='.repeat((4-x.length%4)%4)); const out=new Uint8Array(raw.length); for(let i=0;i<raw.length;i++) out[i]=raw.charCodeAt(i); return out.buffer; }
function toB64url(buf: ArrayBuffer): string { let s=''; for(const b of new Uint8Array(buf)) s+=String.fromCharCode(b); return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); }
async function jsonResponse(r: Response): Promise<Record<string, any>> { const d=await r.json().catch(()=>({})); if(!r.ok) throw new Error(d.message ?? d.error ?? `HTTP ${r.status}`); return d; }
export function webAuthnSupported(): boolean { return typeof window!=='undefined' && window.isSecureContext && typeof PublicKeyCredential!=='undefined' && !!navigator.credentials?.create && !!navigator.credentials?.get; }
export async function listWebAuthnCredentials(): Promise<WebAuthnCredentialInfo[]> { const r=await fetch(apiUrl('/api/webauthn/credentials'),{headers:headers(),cache:'no-store'}); return (await jsonResponse(r)).credentials ?? []; }
export async function enrollWebAuthnCredential(): Promise<{ok:boolean;credentialId?:string;error?:string}> {
  if(!webAuthnSupported()) return {ok:false,error:'Passkeys erfordern HTTPS und ein kompatibles Gerät.'};
  try {
    const begin=await jsonResponse(await fetch(apiUrl('/api/webauthn/register/begin'),{method:'POST',headers:headers()}));
    const pk=begin.publicKey as PublicKeyCredentialCreationOptions;
    const exclude=(pk.excludeCredentials ?? []).map(c=>({...c,id:fromB64url(c.id as unknown as string)}));
    const cred=await navigator.credentials.create({publicKey:{...pk,challenge:fromB64url(pk.challenge as unknown as string),user:{...pk.user,id:fromB64url(pk.user.id as unknown as string)},excludeCredentials:exclude}}) as PublicKeyCredential|null;
    if(!cred) return {ok:false,error:'Registrierung abgebrochen.'};
    const response=cred.response as AuthenticatorAttestationResponse;
    const finish=await jsonResponse(await fetch(apiUrl('/api/webauthn/register/complete'),{method:'POST',headers:headers(),body:JSON.stringify({stateId:begin.stateId,credential:{id:cred.id,rawId:toB64url(cred.rawId),type:cred.type,response:{attestationObject:toB64url(response.attestationObject),clientDataJSON:toB64url(response.clientDataJSON)}}})}));
    return {ok:true,credentialId:finish.credentialId};
  } catch(e) { return {ok:false,error:e instanceof Error?e.message:String(e)}; }
}
export async function requestWebAuthnGrant(action:'device.delete'|'pairing.delete'|'client.server'|'client.kick'):Promise<{ok:boolean;grant?:string;error?:string}> {
  try {
    const challenge=await jsonResponse(await fetch(apiUrl('/api/webauthn/challenge'),{method:'POST',headers:headers(),body:JSON.stringify({action})}));
    if(challenge.mode==='disabled-dev') { const d=await jsonResponse(await fetch(apiUrl('/api/webauthn/assert'),{method:'POST',headers:headers(),body:JSON.stringify({action,challenge:challenge.challenge,response:'dev-only-placeholder'})})); return {ok:true,grant:d.grant??d.token}; }
    if(!webAuthnSupported()) return {ok:false,error:'FIDO2 ist auf diesem Gerät nicht verfügbar.'};
    const pk=challenge.publicKey as PublicKeyCredentialRequestOptions;
    const allowed=(pk.allowCredentials??[]).map(c=>({...c,id:fromB64url(c.id as unknown as string)}));
    const cred=await navigator.credentials.get({publicKey:{...pk,challenge:fromB64url(pk.challenge as unknown as string),allowCredentials:allowed}}) as PublicKeyCredential|null;
    if(!cred) return {ok:false,error:'Bestätigung abgebrochen.'};
    const r=cred.response as AuthenticatorAssertionResponse;
    const data=await jsonResponse(await fetch(apiUrl('/api/webauthn/assert'),{method:'POST',headers:headers(),body:JSON.stringify({action,stateId:challenge.stateId,credential:{id:cred.id,rawId:toB64url(cred.rawId),type:cred.type,response:{authenticatorData:toB64url(r.authenticatorData),clientDataJSON:toB64url(r.clientDataJSON),signature:toB64url(r.signature),userHandle:r.userHandle?toB64url(r.userHandle):null}}})}));
    return {ok:true,grant:data.grant??data.token};
  } catch(e) { return {ok:false,error:e instanceof Error?e.message:String(e)}; }
}
