/**
 * Regelwerk – Betriebsregeln & Zugangskontrolle für das EDM-Gerät
 * (Honeywell CT45P-X0N). Öffentlicher Einstiegspunkt.
 *
 *   1. Nutzung nur auf dem Betriebsgelände (Geofence, fail-closed)
 *   2. EDM-Gerätebindung erforderlich (keine einfache Drittnutzung)
 *   3. Kenntnisnachweis erforderlich (Einweisung, ≥ 80 %)
 */

export { AppError, DeviceError, NetworkError, RbacError, RegulationError, toUserMessage } from './errors';
export { ACTION_MATRIX, ROLE_LABELS, Role, hasRole, requireAction, requireRole } from './rbac';
export type { RbacIdentity } from './rbac';
export { checkPremises, getCurrentPosition, haversineMeters, isInsidePremises } from './geofence';
export type { GeofenceCheck, GeoPoint, PositionFix, Premises } from './geofence';
export { bindByBlePairing, bindByDeviceCode, detectRuntimeId, verifyPresence } from './deviceBinding';
export type { DeviceBinding } from './deviceBinding';
export {
  KNOWLEDGE_PASS_THRESHOLD,
  KNOWLEDGE_QUESTIONS,
  KNOWLEDGE_VALIDITY_DAYS,
  evaluateAnswers,
  isCertificateValid,
  issueCertificate,
} from './knowledge';
export type { KnowledgeAttempt, KnowledgeCertificate, KnowledgeQuestion } from './knowledge';
export { Gatekeeper } from './gatekeeper';
export type { AccessDecision, RegulationAuditEntry, RegulationState } from './gatekeeper';
