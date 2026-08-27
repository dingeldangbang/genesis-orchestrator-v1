import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Deterministische Laufzeit-Kennung für die EDM-Gerätebindung.
vi.mock('@capacitor/device', () => ({
  Device: { getId: vi.fn(async () => ({ identifier: 'test-device-123' })) },
}));

import { Gatekeeper } from './gatekeeper';
import { bindByDeviceCode } from './deviceBinding';
import { evaluateAnswers, issueCertificate, KNOWLEDGE_QUESTIONS } from './knowledge';
import { Role } from './rbac';

const NS = 'uhal.regulation.';

function clearRegulationStorage(): void {
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key?.startsWith(NS)) window.localStorage.removeItem(key);
  }
}

function stubGeolocation(
  handler: (success: (p: any) => void, error: (e: any) => void) => void,
): void {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: handler },
  });
}

function atPremises(): void {
  stubGeolocation((success) =>
    success({
      coords: { latitude: 52.51627, longitude: 13.3777, accuracy: 10 },
      timestamp: Date.now(),
    }),
  );
}

function geolocationDenied(): void {
  stubGeolocation((_s, error) => error({ code: 1, message: 'denied' }));
}

function removeGeolocation(): void {
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined });
}

async function validCertificate() {
  return issueCertificate(evaluateAnswers(KNOWLEDGE_QUESTIONS.map((q) => q.correct)));
}

let keeper: Gatekeeper;

beforeEach(() => {
  clearRegulationStorage();
  keeper = new Gatekeeper();
});

afterEach(() => {
  clearRegulationStorage();
  removeGeolocation();
});

describe('Regelwerk – Gatekeeper (Persistenz & Audit)', () => {
  it('configurePremises validiert den Radius (10 m … 10.000 m)', async () => {
    await expect(
      keeper.configurePremises({ name: 'X', lat: 52.5, lng: 13.4, radiusM: 5, configuredBy: 't' }),
    ).rejects.toThrowError(/10 m und 10.000 m/);
    await expect(
      keeper.configurePremises({ name: 'X', lat: 52.5, lng: 13.4, radiusM: 20000, configuredBy: 't' }),
    ).rejects.toThrowError(/10 m und 10.000 m/);
  });

  it('configurePremises persistiert das Gelände und schreibt einen Audit-Eintrag', async () => {
    const premises = await keeper.configurePremises({
      name: 'Werk Berlin',
      lat: 52.51627,
      lng: 13.3777,
      radiusM: 250,
      configuredBy: 'Berechtigter',
    });
    expect(keeper.getPremises()).toEqual(premises);
    const audit = keeper.listAudit();
    expect(audit[audit.length - 1]?.event).toBe('premises_configured');
    expect(audit[audit.length - 1]?.granted).toBe(true);
  });

  it('saveBinding/unbind persistieren die EDM-Bindung (anonymisiert)', async () => {
    const binding = await bindByDeviceCode('CT45P-4242');
    expect(binding.method).toBe('device-code');
    expect(binding.bindingId).toMatch(/^EDM_[0-9a-f]{20}$/);
    expect(binding.runtimeId).toBe('cap:test-device-123');
    keeper.saveBinding(binding);
    expect(keeper.getBinding()?.deviceCode).toBe('CT45P-4242');
    keeper.unbind();
    expect(keeper.getBinding()).toBeNull();
  });

  it('Audit wird auf 300 Einträge begrenzt', () => {
    for (let i = 0; i < 320; i++) keeper.audit('noise', `x${i}`, false);
    expect(keeper.listAudit()).toHaveLength(300);
    expect(keeper.listAudit()[keeper.listAudit().length - 1]?.detail).toBe('x319');
  });
});

describe('Regelwerk – Gatekeeper (quickCheck, fail-closed)', () => {
  it('ohne alles: gesperrt, Rolle Gast, drei fehlende Nachweise', () => {
    const decision = keeper.quickCheck();
    expect(decision.granted).toBe(false);
    expect(decision.role).toBe(Role.guest);
    expect(decision.missing).toEqual(
      expect.arrayContaining([
        'EDM-Gerät nicht gebunden',
        'Kein gültiger Kenntnisnachweis (Einweisung erforderlich)',
        'Betriebsgelände nicht konfiguriert',
      ]),
    );
  });

  it('abgelaufener Lockout wird automatisch aufgehoben', () => {
    window.localStorage.setItem(
      `${NS}lockedOutUntil`,
      JSON.stringify(Date.now() - 1000),
    );
    expect(keeper.getLockoutUntil()).toBeNull();
    expect(keeper.quickCheck().missing.some((m) => m.startsWith('Lockout aktiv'))).toBe(false);
  });
});

describe('Regelwerk – Gatekeeper (Vollprüfung & Lockout)', () => {
  it('vollständiger Happy Path: Gelände + Bindung + Kenntnis → Freischaltung L2', async () => {
    atPremises();
    await keeper.configurePremises({
      name: 'Werk Berlin',
      lat: 52.51627,
      lng: 13.3777,
      radiusM: 250,
      configuredBy: 'Berechtigter',
    });
    keeper.saveBinding(await bindByDeviceCode('CT45P-4242'));
    keeper.saveCertificate(await validCertificate());

    const decision = await keeper.fullCheck();
    expect(decision.granted).toBe(true);
    expect(decision.role).toBe(Role.service);
    expect(decision.reasons).toHaveLength(3);
    expect(keeper.listAudit()[keeper.listAudit().length - 1]?.event).toBe('access_granted');

    // Sitzung aktiv → quickCheck schaltet ebenfalls frei.
    expect(keeper.getSessionActive()).toBe(true);
    expect(keeper.quickCheck().granted).toBe(true);

    keeper.closeSession('Testende');
    expect(keeper.getSessionActive()).toBe(false);
    expect(keeper.quickCheck().granted).toBe(false);
    expect(keeper.listAudit()[keeper.listAudit().length - 1]?.event).toBe('session_closed');
  });

  it('Standort-Verweigerung zählt als Fehlversuch (Audit: access_denied)', async () => {
    geolocationDenied();
    await keeper.configurePremises({
      name: 'Werk Berlin',
      lat: 52.51627,
      lng: 13.3777,
      radiusM: 250,
      configuredBy: 'Berechtigter',
    });
    keeper.saveBinding(await bindByDeviceCode('CT45P-4242'));
    keeper.saveCertificate(await validCertificate());

    const decision = await keeper.fullCheck();
    expect(decision.granted).toBe(false);
    expect(decision.missing.join(' ')).toContain('Standortberechtigung verweigert');
    expect(keeper.listAudit()[keeper.listAudit().length - 1]?.event).toBe('access_denied');
    expect(keeper.getFailedAttempts()).toHaveLength(1);
  });

  it('Lockout nach 5 Fehlversuchen: weitere Vollprüfung wird abgewiesen', async () => {
    geolocationDenied();
    await keeper.configurePremises({
      name: 'Werk Berlin',
      lat: 52.51627,
      lng: 13.3777,
      radiusM: 250,
      configuredBy: 'Berechtigter',
    });
    keeper.saveBinding(await bindByDeviceCode('CT45P-4242'));
    keeper.saveCertificate(await validCertificate());

    let lastUntil: number | undefined;
    for (let i = 0; i < 5; i++) {
      const decision = await keeper.fullCheck();
      expect(decision.granted).toBe(false);
      lastUntil = decision.lockedOutUntil;
    }
    expect(lastUntil).toBeDefined();
    expect(lastUntil!).toBeGreaterThan(Date.now());
    expect(keeper.listAudit().some((e) => e.event === 'lockout')).toBe(true);

    // 6. Versuch: sofortige Abweisung durch den Lockout.
    const blocked = await keeper.fullCheck();
    expect(blocked.granted).toBe(false);
    expect(blocked.missing[0]).toContain('Lockout aktiv');
    expect(keeper.listAudit()[keeper.listAudit().length - 1]?.event).toBe('check_blocked');
    expect(keeper.quickCheck().lockedOutUntil).toBeDefined();
  });
});
