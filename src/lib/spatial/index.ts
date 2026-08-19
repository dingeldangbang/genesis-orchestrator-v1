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
export { SPATIAL_COLORS, classifyObject, colorForType, filterForView, isPersistable, renderPointSize } from './colors';
export type { SemanticType, ViewMode } from './colors';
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

// Deduplizierung & Gebäude-Mehrfach-Scan-Erkennung
export {
  Deduplicator,
  boundsOf,
  buildingFingerprint,
  diffScan,
  distanceDedupe,
  voxelGridDownsample,
} from './dedupe';
export type { Bounds, Point3, VoxelDiff } from './dedupe';

// Wand-vs.-Mensch-Pipeline (PCA-Planarity, RANSAC, Zylinderfilter)
export {
  DEFAULT_WALL_HUMAN_PARAMS,
  classifyWallsAndHumans,
  covariance3,
  cylinderFilter,
  eigenvaluesSymmetric3,
  planeDistance,
  planarityScore,
  ransacPlanes,
  removeWallPoints,
  spatialExtent,
  sphericity,
  validateHumanCluster,
} from './wallPerson';
export type {
  DistanceCategory,
  HumanClusterResult,
  HumanValidation,
  MotionEvidence,
  Plane,
  WallClusterResult,
  WallHumanClassification,
  WallHumanParams,
} from './wallPerson';

// Räumliche Gruppierung (DBSCAN) + Merkmalsextraktion
export { clusterFeatures, dbscan } from './clustering';
export type { ClusterResult } from './clustering';

// Szenarien & Avatare (taktisch: rot/grün/grau)
export { FACTION_COLORS, SCENARIO_LABELS, ScenarioEngine } from './scenarios';
export type { AvatarFaction, ScenarioAvatar, ScenarioType, TrajectoryPoint } from './scenarios';

// Kartierungsfortschritt aus korrelierten Netzwerkdaten
export { combineCorrelation, evaluateMappingProgress } from './progressGate';
export type { MappingCell, ProgressReport } from './progressGate';

// Geo-Transformationen (OSM-Mathematik, offline)
export { geoToLocalMeters, geoWeightedCentroid, localMetersToGeo, metersPerDegLng, osmTileXY, webMercator } from './geo';
export type { GatewayReading, GeoPoint } from './geo';

// BLE→UWB-Handshake & DS-TWR
export {
  DEFAULT_PROXIMITY_THRESHOLDS,
  ProximityStateMachine,
  dsTwrDistanceMeters,
} from './handshake';
export type {
  ProximityContext,
  ProximityPhase,
  ProximityThresholds,
  ProximityTransition,
} from './handshake';
