/**
 * 88P3dKart – Farbkodierung & Speicherrichtlinie (verbindlich).
 *
 *   Grau   #888888  Raumstruktur (unbelebt)      → speichern
 *   Blau   #4488FF  Elektronische Geräte          → anonymisiert speichern
 *   Grün   #44FF88  Personen/Tiere                → NUR Live-View, NIE speichern
 *   Rot    #FF3333  Ausgänge/Fenster              → speichern
 *   Gelb   #FFCC00  Nutzer-Markierungen           → speichern
 */

export const SPATIAL_COLORS = {
  structure: '#888888',
  structureWallMain: '#AAAAAA',
  structureWallInner: '#888888',
  structureFloor: '#666666',
  structureCeiling: '#CCCCCC',
  structureFurniture: '#777777',
  structureUnknown: '#555555',
  device: '#4488FF',
  deviceBleToken: '#44CCFF',
  deviceWifi: '#4488FF',
  deviceUwb: '#2244AA',
  devicePhone: '#00CCDD',
  livePerson: '#44FF88',
  liveAnimal: '#44FF88',
  exit: '#FF3333',
  window: '#FF6633',
  emergencyExit: '#FF0000',
  marker: '#FFCC00',
} as const;

export type SemanticType =
  | 'wall'
  | 'floor'
  | 'ceiling'
  | 'furniture'
  | 'device'
  | 'exit'
  | 'window'
  | 'marker'
  | 'unknown';

/** Typen, die ausschließlich im Live-View existieren und NIE persistiert werden. */
export const LIVE_ONLY_TYPES = ['person', 'animal', 'moving_person'] as const;
export type LiveOnlyType = (typeof LIVE_ONLY_TYPES)[number];

/** Persistierbare semantische Typen (DSGVO-Filter der Spezifikation). */
export function isPersistable(semanticType: string): boolean {
  return !(LIVE_ONLY_TYPES as readonly string[]).includes(semanticType);
}

export function colorForType(type: SemanticType | string): string {
  switch (type) {
    case 'wall':
      return SPATIAL_COLORS.structureWallInner;
    case 'floor':
      return SPATIAL_COLORS.structureFloor;
    case 'ceiling':
      return SPATIAL_COLORS.structureCeiling;
    case 'furniture':
      return SPATIAL_COLORS.structureFurniture;
    case 'device':
      return SPATIAL_COLORS.device;
    case 'exit':
      return SPATIAL_COLORS.exit;
    case 'window':
      return SPATIAL_COLORS.window;
    case 'marker':
      return SPATIAL_COLORS.marker;
    default:
      return SPATIAL_COLORS.structureUnknown;
  }
}

/** Objekt-Klassifikation nach Geometrie & Kontext (Entscheidungsbaum der Spezifikation). */
export function classifyObject(input: {
  height: number;
  aspectRatio: number;
  isMoving: boolean;
  area?: number;
  volume?: number;
  hasElectronicSignature?: boolean;
  isOpening?: boolean;
}): SemanticType | 'person' | 'animal' {
  const { height, aspectRatio, isMoving, area, volume, hasElectronicSignature, isOpening } = input;

  if (hasElectronicSignature) return 'device';
  if (isOpening) return 'exit';
  if (height >= 1.2 && height <= 2.2 && aspectRatio < 0.7 && isMoving) return 'person';
  if (height < 1.2 && aspectRatio > 0.5 && isMoving) return 'animal';
  if (height < 0.1 && (area ?? 0) >= 0.5) return 'floor';
  if (height < 0.3 && (area ?? 0) >= 2) return 'wall';
  if ((volume ?? 0) > 0.2 && !isMoving) return 'furniture';
  return 'unknown';
}
