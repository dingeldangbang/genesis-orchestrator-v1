import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getGatewayBase, setGatewayBase } from './services';

const STORAGE_KEY = 'platform.gateway.base';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllEnvs();
});

describe('Gateway-Basis (VITE_API_BASE & Nutzer-Override)', () => {
  it('ohne Build-Wert und ohne Nutzer-Wert: gleicher Ursprung (leerer String)', () => {
    expect(getGatewayBase()).toBe('');
  });

  it('VITE_API_BASE wird als Build-Zeit-Default genutzt (Slash normalisiert)', () => {
    vi.stubEnv('VITE_API_BASE', 'https://pi.dingelschwinng.local/');
    expect(getGatewayBase()).toBe('https://pi.dingelschwinng.local');
  });

  it('Nutzer-gesetzte Basis überschreibt den Build-Wert', () => {
    vi.stubEnv('VITE_API_BASE', 'https://build.example');
    setGatewayBase('https://runtime.example///');
    expect(getGatewayBase()).toBe('https://runtime.example');
  });

  it('explizit geleerte Nutzer-Basis bleibt leer (gleicher Ursprung, trotz Build-Wert)', () => {
    vi.stubEnv('VITE_API_BASE', 'https://build.example');
    setGatewayBase('');
    expect(getGatewayBase()).toBe('');
  });

  it('setGatewayBase persistiert in localStorage', () => {
    setGatewayBase('https://gw.example');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('https://gw.example');
  });
});
