/**
 * Regelwerk – Gatekeeper (Zugangs-Orchestrierung, real).
 *
 * Betriebsregeln für das EDM-Gerät (Honeywell CT45P-X0N):
 *   1. Nutzung NUR auf dem Betriebsgelände (Geofence, fail-closed)
 *   2. Gebundenes EDM-Gerät erforderlich (keine Drittnutzung)
 *   3. Kenntnisnachweis erforderlich (Einweisung, ≥ 80 %, 12 Monate gültig)
 *
 * Alle Prüfungen werden audit-log-persistiert; wiederholte Fehlversuche
 * führen zu einem zeitlichen Lockout (echte Zeitstempel, keine Simulation).
 */

import { DeviceBinding, verifyPresence } from './deviceBinding';
import { GeofenceCheck, Premises, checkPremises } from './geofence';
import { KnowledgeCertificate, isCertificateValid } from './knowledge';
import { Role, RbacIdentity } from './rbac';
import { sha256Hex } from '../spatial/sha256';

const NS = 'uhal.regulation';

const memoryFallback = new Map<string, string>();

function storageOk(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const k = `${NS}.__probe__`;
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

const useLocal = storageOk();

function readJSON<T>(key: string, fallback: T): T {
  const full = `${NS}.${key}`;
  try {
    const raw = useLocal ? window.localStorage.getItem(full) : memoryFallback.get(full) ?? null;
    if (raw === null || raw === undefined) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown): void {
  const full = `${NS}.${key}`;
  const raw = JSON.stringify(value);
  if (useLocal) window.localStorage.setItem(full, raw);
  else memoryFallback.set(full, raw);
}

export interface RegulationAuditEntry {
  time: number;
  event: string;
  detail: string;
  granted: boolean;
}

export interface AccessDecision {
  granted: boolean;
  reasons: string[]; // erfüllte Voraussetzungen
  missing: string[]; // fehlende Voraussetzungen
  geofence?: GeofenceCheck;
  presence?: { present: boolean; detail: string };
  knowledgeValid: boolean;
  role: Role;
  lockedOutUntil?: number;
}

export interface RegulationState {
  premises: Premises | null;
  binding: DeviceBinding | null;
  certificate: KnowledgeCertificate | null;
  activeSince: string | null;
  identity: RbacIdentity | null;
}

const LOCKOUT_THRESHOLD = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 Minuten

export class Gatekeeper {
  // ── Persistierte Regelwerk-Bestandteile ──
  getPremises(): Premises | null {
    return readJSON<Premises | null>('premises', null);
  }

  async configurePremises(input: { name: string; lat: number; lng: number; radiusM: number; configuredBy: string }): Promise<Premises> {
    if (!(input.radiusM >= 10 && input.radiusM <= 10000)) {
      throw new Error('Geländeradius muss zwischen 10 m und 10.000 m liegen.');
    }
    const premises: Premises = {
      id: `prem_${Date.now().toString(36)}`,
      name: input.name,
      center: { lat: input.lat, lng: input.lng },
      radiusM: input.radiusM,
      configuredAt: new Date().toISOString(),
      configuredBy: input.configuredBy,
    };
    writeJSON('premises', premises);
    this.audit('premises_configured', `Gelände „${premises.name}" (${premises.radiusM} m)`, true);
    return premises;
  }

  getBinding(): DeviceBinding | null {
    return readJSON<DeviceBinding | null>('binding', null);
  }

  saveBinding(binding: DeviceBinding): void {
    writeJSON('binding', binding);
    this.audit('device_bound', `EDM-Gerät gebunden (${binding.method}, Code ${binding.deviceCode.slice(0, 2)}**)`, true);
  }

  unbind(): void {
    writeJSON('binding', null);
    this.audit('device_unbound', 'EDM-Bindung entfernt', true);
  }

  getCertificate(): KnowledgeCertificate | null {
    return readJSON<KnowledgeCertificate | null>('certificate', null);
  }

  saveCertificate(cert: KnowledgeCertificate): void {
    writeJSON('certificate', cert);
    this.audit('knowledge_passed', `Kenntnisnachweis bestanden (${Math.round(cert.score * 100)} %)`, true);
  }

  // ── Lockout (echte Zeitstempel) ──
  getFailedAttempts(): number[] {
    return readJSON<number[]>('failedAttempts', []);
  }

  private recordFailure(): number | undefined {
    const attempts = this.getFailedAttempts().filter((t) => Date.now() - t < LOCKOUT_MS);
    attempts.push(Date.now());
    writeJSON('failedAttempts', attempts);
    if (attempts.length >= LOCKOUT_THRESHOLD) {
      const until = Date.now() + LOCKOUT_MS;
      writeJSON('lockedOutUntil', until);
      this.audit('lockout', `Zugang für 15 Minuten gesperrt (${attempts.length} Fehlversuche)`, false);
      return until;
    }
    return undefined;
  }

  getLockoutUntil(): number | null {
    const until = readJSON<number | null>('lockedOutUntil', null);
    if (until && Date.now() < until) return until;
    if (until) writeJSON('lockedOutUntil', null);
    return null;
  }

  // ── Audit ──
  audit(event: string, detail: string, granted: boolean): void {
    const entries = readJSON<RegulationAuditEntry[]>('audit', []);
    entries.push({ time: Date.now(), event, detail, granted });
    writeJSON('audit', entries.slice(-300));
  }

  listAudit(): RegulationAuditEntry[] {
    return readJSON<RegulationAuditEntry[]>('audit', []);
  }

  // ── Freischaltung ──
  getSessionActive(): boolean {
    return readJSON<boolean>('sessionActive', false);
  }

  private setSessionActive(active: boolean): void {
    writeJSON('sessionActive', active);
  }

  /**
   * Schnelle Sitzungsbewertung beim App-Start (ohne Geofence-Neuprüfung):
   * Bindung + Kenntnisnachweis müssen gelten; der Geländenachweis wird
   * bei der Vollprüfung verlangt und hier als zuletzt bestandener
   * Nachweis übernommen (persistiert).
   */
  quickCheck(): AccessDecision {
    const reasons: string[] = [];
    const missing: string[] = [];
    const binding = this.getBinding();
    const certificate = this.getCertificate();
    const knowledgeValid = isCertificateValid(certificate);
    const lockedOutUntil = this.getLockoutUntil();
    const lastGeofenceOk = readJSON<boolean>('lastGeofenceOk', false);

    if (binding) reasons.push(`EDM-Gerät gebunden (${binding.method})`);
    else missing.push('EDM-Gerät nicht gebunden');
    if (knowledgeValid) reasons.push('Kenntnisnachweis gültig');
    else missing.push('Kein gültiger Kenntnisnachweis (Einweisung erforderlich)');
    if (this.getPremises()) {
      if (lastGeofenceOk) reasons.push('Betriebsgelände-Nachweis erbracht');
      else missing.push('Betriebsgelände-Nachweis ausstehend/verweigert');
    } else {
      missing.push('Betriebsgelände nicht konfiguriert');
    }

    let locked: number | undefined;
    if (lockedOutUntil) {
      locked = lockedOutUntil;
      missing.push(`Lockout aktiv bis ${new Date(lockedOutUntil).toLocaleTimeString()}`);
    }

    const granted = missing.length === 0 && !lockedOutUntil && this.getSessionActive();
    return {
      granted,
      reasons,
      missing,
      knowledgeValid,
      role: granted ? Role.service : Role.guest,
      lockedOutUntil: locked,
    };
  }

  /** Vollprüfung inkl. Geofence + Präsenz (wird für die Freischaltung verlangt). */
  async fullCheck(): Promise<AccessDecision> {
    const lockedOutUntil = this.getLockoutUntil();
    if (lockedOutUntil) {
      const decision: AccessDecision = {
        granted: false,
        reasons: [],
        missing: [`Lockout aktiv bis ${new Date(lockedOutUntil).toLocaleTimeString()} (${LOCKOUT_THRESHOLD} Fehlversuche)`],
        knowledgeValid: isCertificateValid(this.getCertificate()),
        role: Role.guest,
        lockedOutUntil,
      };
      this.audit('check_blocked', 'Vollprüfung während Lockout abgewiesen', false);
      return decision;
    }

    const reasons: string[] = [];
    const missing: string[] = [];

    // 1) Betriebsgelände (fail-closed)
    const geofence = await checkPremises(this.getPremises());
    writeJSON('lastGeofenceOk', geofence.ok);
    if (geofence.ok) reasons.push(geofence.detail);
    else missing.push(geofence.detail);

    // 2) EDM-Bindung + Präsenz
    const binding = this.getBinding();
    let presence: { present: boolean; detail: string } | undefined;
    if (!binding) {
      missing.push('Kein EDM-Gerät gebunden – Erstbindung erforderlich.');
    } else {
      presence = await verifyPresence(binding);
      if (presence.present) reasons.push(presence.detail);
      else missing.push(presence.detail);
    }

    // 3) Kenntnisnachweis
    const certificate = this.getCertificate();
    const knowledgeValid = isCertificateValid(certificate);
    if (knowledgeValid) {
      reasons.push(`Kenntnisnachweis gültig bis ${new Date(certificate!.expiresAt).toLocaleDateString()}`);
    } else if (certificate) {
      missing.push('Kenntnisnachweis abgelaufen – erneute Einweisung erforderlich.');
    } else {
      missing.push('Kein Kenntnisnachweis – Einweisung erforderlich (Drittnutzung ausgeschlossen).');
    }

    const granted = missing.length === 0;
    if (granted) {
      this.setSessionActive(true);
      const identity: RbacIdentity = {
        subject: binding!.deviceCode,
        role: Role.service,
        grantedBy: 'gatekeeper',
        grantedAt: new Date().toISOString(),
      };
      writeJSON('identity', identity);
      this.audit('access_granted', 'Alle Voraussetzungen erfüllt – Nutzung freigeschaltet', true);
    } else {
      const until = this.recordFailure();
      this.audit('access_denied', missing.join(' | '), false);
      return {
        granted: false,
        reasons,
        missing,
        geofence,
        presence,
        knowledgeValid,
        role: Role.guest,
        lockedOutUntil: until,
      };
    }

    return { granted: true, reasons, missing, geofence, presence, knowledgeValid, role: Role.service };
  }

  /** Sitzung beenden (z. B. beim Verlassen des Geländes). */
  closeSession(reason: string): void {
    this.setSessionActive(false);
    this.audit('session_closed', reason, true);
  }

  /** Vollständiges Regelwerk zurücksetzen (nur Notfall-Rolle). */
  async wipe(identity: RbacIdentity): Promise<void> {
    if (identity.role < Role.emergency) {
      throw new Error('Nur die Notfall-Rolle (L5) darf das Regelwerk zurücksetzen.');
    }
    for (const key of ['premises', 'binding', 'certificate', 'failedAttempts', 'lockedOutUntil', 'sessionActive', 'identity', 'lastGeofenceOk']) {
      writeJSON(key, null);
    }
    this.audit('regulation_wiped', 'Regelwerk durch Notfall-Rolle zurückgesetzt', true);
  }

  async stateChecksum(): Promise<string> {
    const state = {
      premises: this.getPremises(),
      binding: this.getBinding(),
      certificate: this.getCertificate(),
    };
    const hash = await sha256Hex(JSON.stringify(state));
    return hash.slice(0, 16);
  }
}
