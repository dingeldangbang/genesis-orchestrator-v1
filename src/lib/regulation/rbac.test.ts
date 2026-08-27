import { describe, expect, it } from 'vitest';
import { ACTION_MATRIX, ROLE_LABELS, Role, hasRole, requireAction, requireRole } from './rbac';
import { RbacError } from './errors';
import type { RbacIdentity } from './rbac';

function identity(role: Role): RbacIdentity {
  return { subject: `subj-${role}`, role, grantedBy: 'test', grantedAt: new Date().toISOString() };
}

describe('Regelwerk – RBAC', () => {
  it('Rollen-Hierarchie guest(0) < operator(1) < service(2) < developer(3) < expert(4) < emergency(5)', () => {
    expect(Role.guest).toBe(0);
    expect(Role.operator).toBe(1);
    expect(Role.service).toBe(2);
    expect(Role.developer).toBe(3);
    expect(Role.expert).toBe(4);
    expect(Role.emergency).toBe(5);
    expect(ROLE_LABELS[Role.service]).toBe('Service (L2)');
    expect(Object.keys(ROLE_LABELS)).toHaveLength(6);
  });

  it('Action-Matrix entspricht der Spezifikation (Mindestrolle je Aktion)', () => {
    expect(ACTION_MATRIX).toEqual({
      'app.view': Role.guest,
      'devices.read': Role.operator,
      'terminal.open': Role.service,
      'device.interactive': Role.service,
      'dongle.flash': Role.developer,
      'network.ssh': Role.developer,
      'factory.reset': Role.expert,
      'hv.workflow': Role.expert,
      'emergency.override': Role.emergency,
    });
  });

  it('hasRole: höhere Rollen erfüllen niedrigere Mindestrollen', () => {
    expect(hasRole(identity(Role.guest), Role.guest)).toBe(true);
    expect(hasRole(identity(Role.guest), Role.operator)).toBe(false);
    expect(hasRole(identity(Role.emergency), Role.expert)).toBe(true);
    expect(hasRole(identity(Role.service), Role.developer)).toBe(false);
  });

  it('requireRole wirft RbacError mit Rollen-Labels, wenn Rolle fehlt', () => {
    expect(() => requireRole(identity(Role.operator), Role.developer)).toThrowError(RbacError);
    expect(() => requireRole(identity(Role.operator), Role.developer)).toThrowError(
      /Operator \(L1\).*Developer \(L3\)/s,
    );
    expect(() => requireRole(identity(Role.expert), Role.service)).not.toThrow();
  });

  it('requireAction: Aktion verlangt dokumentierte Mindestrolle', () => {
    // L2 (Service, Rollen nach bestandener Vollprüfung) darf Terminal öffnen …
    expect(() => requireAction(identity(Role.service), 'terminal.open')).not.toThrow();
    // … aber keinen Dongle flashen (L3) und keinen Factory Reset (L4).
    expect(() => requireAction(identity(Role.service), 'dongle.flash')).toThrowError(RbacError);
    expect(() => requireAction(identity(Role.service), 'factory.reset')).toThrowError(
      /erfordert mindestens Expert \(L4\)/,
    );
    expect(() => requireAction(identity(Role.expert), 'factory.reset')).not.toThrow();
    expect(() => requireAction(identity(Role.operator), 'emergency.override')).toThrowError(
      RbacError,
    );
    expect(() => requireAction(identity(Role.emergency), 'emergency.override')).not.toThrow();
  });

  it('requireAction: unbekannte Aktionen werden abgelehnt (fail-closed)', () => {
    expect(() => requireAction(identity(Role.emergency), 'does.not.exist')).toThrowError(
      'Unbekannte Aktion: does.not.exist',
    );
  });
});
