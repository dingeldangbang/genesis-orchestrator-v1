/** Short-lived browser session token helpers; no credentials are persisted. */
const KEY = 'dgs.auth.token';
export function getAuthToken(): string {
  try { return typeof window === 'undefined' ? '' : window.sessionStorage.getItem(KEY) ?? window.localStorage.getItem(KEY) ?? ''; } catch { return ''; }
}
export function setAuthToken(token: string, persist = false): void {
  try {
    if (typeof window === 'undefined') return;
    const value = token.trim();
    window.sessionStorage.setItem(KEY, value);
    if (persist) window.localStorage.setItem(KEY, value); else window.localStorage.removeItem(KEY);
  } catch { /* Storage may be disabled. */ }
}
export function clearAuthToken(): void {
  try { if (typeof window !== 'undefined') { window.sessionStorage.removeItem(KEY); window.localStorage.removeItem(KEY); } } catch { /* ignore */ }
}
export async function revokeAuthToken(base: string): Promise<boolean> {
  const token = getAuthToken();
  if (!token) return true;
  const url = base.trim() ? `${base.trim().replace(/\/+$/, '')}/api/logout` : '/api/logout';
  try {
    const response = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    return response.ok;
  } catch { return false; }
}

export async function loginAgainstGateway(base: string, email: string, password: string): Promise<{ ok: boolean; token?: string; role?: string; error?: string }> {
  const url = base.trim() ? `${base.trim().replace(/\/+$/, '')}/api/logout` : '/api/logout';
  try {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim(), password }), cache: 'no-store' });
    const data = await response.json().catch(() => ({})) as { token?: string; message?: string; user?: { role?: string } };
    if (!response.ok || !data.token) return { ok: false, error: data.message ?? `Anmeldung fehlgeschlagen (HTTP ${response.status})` };
    setAuthToken(data.token);
    return { ok: true, token: data.token, role: data.user?.role };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) }; }
}
