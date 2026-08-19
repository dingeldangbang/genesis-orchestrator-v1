/**
 * Regelwerk – Fehler-Hierarchie (fehlt laut README-Komponententabelle,
 * hier real ergänzt). AppError/RbacError/NetworkError/DeviceError mit
 * zentraler Nutzer-Meldung (de).
 */

export class AppError extends Error {
  readonly code: string;
  readonly cause?: unknown;

  constructor(message: string, code = 'APP_ERROR', cause?: unknown) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.cause = cause;
  }
}

export class RbacError extends AppError {
  constructor(message: string, cause?: unknown) {
    super(message, 'RBAC_DENIED', cause);
  }
}

export class NetworkError extends AppError {
  constructor(message: string, cause?: unknown) {
    super(message, 'NETWORK_ERROR', cause);
  }
}

export class DeviceError extends AppError {
  constructor(message: string, cause?: unknown) {
    super(message, 'DEVICE_ERROR', cause);
  }
}

export class RegulationError extends AppError {
  constructor(message: string, code = 'REGULATION_DENIED', cause?: unknown) {
    super(message, code, cause);
  }
}

/** Einheitliche, deutschsprachige Nutzer-Meldung für beliebige Fehler. */
export function toUserMessage(e: unknown): string {
  if (e instanceof AppError) {
    switch (e.code) {
      case 'RBAC_DENIED':
        return `Zugriff verweigert (Berechtigung): ${e.message}`;
      case 'NETWORK_ERROR':
        return `Netzwerkfehler: ${e.message}`;
      case 'DEVICE_ERROR':
        return `Gerätefehler: ${e.message}`;
      case 'GEOFENCE_DENIED':
        return `Nutzung nur auf dem Betriebsgelände gestattet: ${e.message}`;
      case 'DEVICE_NOT_BOUND':
        return `EDM-Gerät nicht gebunden: ${e.message}`;
      case 'KNOWLEDGE_MISSING':
        return `Kein gültiger Kenntnisnachweis: ${e.message}`;
      case 'LOCKED_OUT':
        return `Zugang vorübergehend gesperrt: ${e.message}`;
      default:
        return e.message;
    }
  }
  if (e instanceof Error) return e.message;
  return String(e);
}
