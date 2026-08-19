/**
 * Regelwerk – RBAC (Rollen & Action-Matrix).
 *
 * Die Rollen-Hierarchie guest(0) < operator(1) < service(2) <
 * developer(3) < expert(4) < emergency(5) und die Action-Matrix sind
 * im README dokumentiert, fehlten aber als Modul — hier real ergänzt.
 */

import { RbacError } from './errors';

export enum Role {
  guest = 0,
  operator = 1,
  service = 2,
  developer = 3,
  expert = 4,
  emergency = 5,
}

export const ROLE_LABELS: Record<Role, string> = {
  [Role.guest]: 'Gast (L0)',
  [Role.operator]: 'Operator (L1)',
  [Role.service]: 'Service (L2)',
  [Role.developer]: 'Developer (L3)',
  [Role.expert]: 'Expert (L4)',
  [Role.emergency]: 'Notfall (L5)',
};

/** Action-Matrix: Mindestrolle je Aktion (gemäß README/RBAC-Spezifikation). */
export const ACTION_MATRIX: Record<string, Role> = {
  'app.view': Role.guest,
  'devices.read': Role.operator,
  'terminal.open': Role.service,
  'device.interactive': Role.service,
  'dongle.flash': Role.developer,
  'network.ssh': Role.developer,
  'factory.reset': Role.expert,
  'hv.workflow': Role.expert,
  'emergency.override': Role.emergency,
};

export interface RbacIdentity {
  subject: string;
  role: Role;
  grantedBy: string;
  grantedAt: string;
}

export function hasRole(identity: RbacIdentity, minimum: Role): boolean {
  return identity.role >= minimum;
}

export function requireRole(identity: RbacIdentity, minimum: Role): void {
  if (!hasRole(identity, minimum)) {
    throw new RbacError(
      `${identity.subject} hat Rolle ${ROLE_LABELS[identity.role]}, erforderlich ist ${ROLE_LABELS[minimum]}.`,
    );
  }
}

export function requireAction(identity: RbacIdentity, action: string): void {
  const minimum = ACTION_MATRIX[action];
  if (minimum === undefined) {
    throw new RbacError(`Unbekannte Aktion: ${action}`);
  }
  if (!hasRole(identity, minimum)) {
    throw new RbacError(
      `Aktion „${action}" erfordert mindestens ${ROLE_LABELS[minimum]} (aktuell: ${ROLE_LABELS[identity.role]}).`,
    );
  }
}
