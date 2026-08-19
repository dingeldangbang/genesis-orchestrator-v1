/**
 * Fleet – Token-Anbindung, Mesh-Netzwerk, Spionage-Erkennung,
 * Geräte-Provisionierung. Öffentlicher Einstiegspunkt.
 */

export {
  ACCEL_LSB_PER_G,
  TOKEN_COMPANY_ID,
  advertisingIntervalMs,
  createTokenQrPayload,
  isTokenMoving,
  parseHeartRateMeasurement,
  parseTokenAdvertising,
  parseTokenCsv,
  parseTokenQr,
  rmssd,
} from './tokenPayload';
export type { CsvParseResult, HeartRateMeasurement, TokenAdvertising, TokenQrPayload } from './tokenPayload';

export { DEFAULT_MESH_CONFIG, MeshEngine, strategyProfile } from './meshEngine';
export type { MeshConfig, MeshMessage, MeshNode, MeshReceiveResult, TransportStrategy } from './meshEngine';

export {
  MAGNETIC_THRESHOLD_UT,
  SUSPICIOUS_PATTERNS,
  SpyGuardStore,
  classifyNetworkDevice,
  evaluateMagneticField,
  fuseSpyEvidence,
  hasSuspiciousPattern,
} from './spyGuard';
export type { DeviceClassification, SpyAuditEntry, SpyEvidence, SpyVerdict } from './spyGuard';

export {
  GATT_BATTERY_LEVEL_CHAR,
  GATT_BATTERY_SERVICE,
  GATT_DEVICE_NAME_CHAR,
  GATT_HEART_RATE_MEASUREMENT_CHAR,
  GATT_HEART_RATE_SERVICE,
  buildGattWrites,
  detectDeviceType,
  validateDeviceConfig,
} from './provisioning';
export type { ConfigValidationResult, DeviceConfig, GattWrite, ProvisionDeviceType } from './provisioning';
