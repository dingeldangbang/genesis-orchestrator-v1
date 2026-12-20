import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearAuthToken, getAuthToken, loginAgainstGateway, revokeAuthToken } from './authToken';

afterEach(() => {
  clearAuthToken();
  vi.unstubAllGlobals();
});

describe('platform authentication requests', () => {
  it('posts credentials to the login route and stores the returned token in session storage', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      token: 'jwt-token',
      user: { role: 'L3' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await loginAgainstGateway('https://gateway.example/', '  operator@example.test  ', 'secret');

    expect(fetchMock).toHaveBeenCalledWith('https://gateway.example/api/login', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email: 'operator@example.test', password: 'secret' }),
    }));
    expect(result).toEqual({ ok: true, token: 'jwt-token', role: 'L3' });
    expect(getAuthToken()).toBe('jwt-token');
    expect(window.sessionStorage.getItem('dgs.auth.token')).toBe('jwt-token');
    expect(window.localStorage.getItem('dgs.auth.token')).toBeNull();
  });

  it('uses the same-origin login route when no gateway base is configured', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'BAD_CREDENTIALS' }), { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await loginAgainstGateway('', 'nobody@example.test', 'wrong');

    expect(fetchMock).toHaveBeenCalledWith('/api/login', expect.objectContaining({ method: 'POST' }));
    expect(result.ok).toBe(false);
    expect(result.error).toContain('401');
    expect(getAuthToken()).toBe('');
  });

  it('posts the active token to logout for server-side revocation', async () => {
    window.sessionStorage.setItem('dgs.auth.token', 'jwt-token');
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(revokeAuthToken('')).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('/api/logout', expect.objectContaining({
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-token' },
    }));
  });
});
