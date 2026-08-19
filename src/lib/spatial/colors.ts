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

/** Punktgrößen je semantischem Typ (Renderer-Konfiguration, Spezifikation §3.2). */
export const RENDER_POINT_SIZES: Record<string, number> = {
  person: 0.15,
  animal: 0.15,
  device: 0.1,
  exit: 0.12,
  window: 0.12,
  marker: 0.1,
  default: 0.05,
};

export function renderPointSize(type: string): number {
  return RENDER_POINT_SIZES[type] ?? RENDER_POINT_SIZES.default;
}

/** Darstellungsmodus: LIVE zeigt alles, PERSISTED filtert Personen/Tiere (DSGVO). */
export type ViewMode = 'live' | 'persisted';

/**
 * Filtert klassifizierte Objekte nach Darstellungsmodus. Im Modus
 * 'persisted' werden Personen/Tiere entfernt – sie bleiben ausschließlich
 * im Live-View (Speicher-Firewall der Spezifikation).
 */
export function filterForView<T extends { type: string }>(items: T[], mode: ViewMode): T[] {
  if (mode === 'live') return items.slice();
  return items.filter((i) => !(LIVE_ONLY_TYPES as readonly string[]).includes(i.type));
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
