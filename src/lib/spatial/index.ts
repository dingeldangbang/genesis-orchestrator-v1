/**
 * 88P3dKart – räumliche Plattform (Signale, Positionierung, Fusion,
 * Persistenz, Export). Öffentlicher Einstiegspunkt.
 */

export {
  KalmanFilter,
  MedianFilter,
  MovingAverageFilter,
  LoRaSignalProcessor,
  hampelFilter,
} from './filters';
export {
  DEFAULT_CALIBRATION,
  calibratePathLoss,
  distanceToRssi,
  rssiToDistance,
} from './pathloss';
export type { CalibrationPoint, PathLossCalibration } from './pathloss';
export {
  euclideanRssiDistance,
  knnLocate,
  localize,
  trilaterate,
  weightedCentroid,
} from './positioning';
export type { Anchor, Fingerprint, Point2D } from './positioning';
export { Ekf2D, ParticleFilter2D } from './fusion';
export { correlateDevices, jaccard, rssiCrossCorrelation, temporalCoincidence } from './correlation';
export type { CorrelationResult, DeviceObservation } from './correlation';
export { consensusSync, scanIntervalMs } from './sync';
export type { ConsensusResult, MotionState } from './sync';
export { sha256Hex, sha256Sync } from './sha256';
export { SPATIAL_COLORS, classifyObject, colorForType, isPersistable } from './colors';
export type { SemanticType } from './colors';
export { SpatialStore, anonymizeId, anonymizeIdSync, granularize } from './persistence';
export type {
  LiveObject,
  RetentionPolicy,
  SpatialAuditEntry,
  SpatialCheckpoint,
  SpatialDevice,
  SpatialSession,
  SpatialVoxel,
} from './persistence';
export { exportSpatial, filterForExport, SUPPORTED_EXPORT_FORMATS, toPoints } from './exporters';
export type { ExportFormat, ExportPoint } from './exporters';

// Wand-/Menschen-Erkennung (reale Sensorfusion, keine Erfindung)
export { discriminate, formatDiscrimination } from './discrimination';
export type { DiscriminationClass, DiscriminationInput, DiscriminationResult } from './discrimination';

// UWB TDoA/AoA & Wi-Fi RTT (reale Berechnungen + Fallback-Strategie)
export { aoaLocate, rttToDistanceMeters, selectFallback, tdoaLocate } from './uwb';
export type { AoaMeasurement, FallbackContext, FallbackDecision, TdoaMeasurement, UwbAnchor } from './uwb';

// Embedded-Optimierungen (Fixed-Point Q16.16, Float16, adaptives Rendering)
export { FIXED_SCALE, fixedAdd, fixedDiv, fixedFromFloat, fixedMult, fixedSub, fixedToFloat } from './fixedpoint';
export { compressPositions, decompressPositions, floatToHalf, halfToFloat } from './float16';
export { AdaptiveFrameGate, scanIntervalForState } from './adaptive';
export type { ScanState } from './adaptive';
