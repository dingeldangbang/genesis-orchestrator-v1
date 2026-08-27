import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backendAgentWsUrl, getBackendBase, setBackendBase } from './rollerguardBackend';


beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllEnvs();
});

describe('RollerGuard-Backend-Basis (VITE_API_BASE & Nutzer-Override)', () => {
  it('Default ohne Build-Wert: lokales Backend 127.0.0.1:8000', () => {
    expect(getBackendBase()).toBe('http://127.0.0.1:8000');
  });

  it('VITE_API_BASE (Gateway) → Backend unter ${base}/rg (nginx-/Proxy-Zuordnung)', () => {
    vi.stubEnv('VITE_API_BASE', 'https://pi.dingelschwinng.local/');
    expect(getBackendBase()).toBe('https://pi.dingelschwinng.local/rg');
  });

  it('Nutzer-Wert überschreibt Build-Default; leere Basis bleibt "nicht konfiguriert"', () => {
    vi.stubEnv('VITE_API_BASE', 'https://build.example');
    setBackendBase('http://192.168.1.20:8000');
    expect(getBackendBase()).toBe('http://192.168.1.20:8000');
    setBackendBase('');
    expect(getBackendBase()).toBe('');
  });

  it('backendAgentWsUrl: http→ws, https→wss, leer bleibt leer', () => {
    expect(backendAgentWsUrl('http://127.0.0.1:8000')).toBe('ws://127.0.0.1:8000/ws/agent');
    expect(backendAgentWsUrl('https://pi.example/rg')).toBe('wss://pi.example/rg/ws/agent');
    expect(backendAgentWsUrl('ws://direct:9000')).toBe('ws://direct:9000/ws/agent');
    expect(backendAgentWsUrl('')).toBe('');
  });
});
