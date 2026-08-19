/**
 * RollerGuard Pro – Quellen-Register (alle 26 Abfragequellen).
 *
 * Ehrliche Verfügbarkeit: Quellen, die im Browser/WebView real laufen
 * (GPS, BLE-Geräte, NFC, Magnetometer, Netzwerk), werden als verfügbar
 * gemeldet und echt ausgeführt. Alle anderen melden ihre tatsächliche
 * Anforderung (API-Key, native Brücke, externer Dienst) – niemals
 * erfundene Ergebnisse.
 */

export type SourceCategory =
  | 'lokal'
  | 'global'
  | 'satellit'
  | 'subghz'
  | 'urban'
  | 'optisch'
  | 'biometrie'
  | 'magnetisch';

export type SourceRequirement =
  | 'browser' // läuft real im WebView/Browser
  | 'api-key' // externer Dienst, API-Schlüssel erforderlich
  | 'native' // native UHAL-/System-Brücke erforderlich
  | 'hardware'; // dedizierte Hardware erforderlich

export interface SourceDef {
  id: string;
  name: string;
  category: SourceCategory;
  technology: string;
  /** Typische Genauigkeit in Metern (für Best-Result-Auswahl) */
  accuracyM: number;
  requirement: SourceRequirement;
}

export const ROLLERGUARD_SOURCES: SourceDef[] = [
  // ── Lokal (real im WebView) ──
  { id: 'ble', name: 'BLE-Scanner', category: 'lokal', technology: 'Web Bluetooth (gekoppelte Geräte)', accuracyM: 2, requirement: 'browser' },
  { id: 'wifi-probe', name: 'WiFi-Status', category: 'lokal', technology: 'Network Information API', accuracyM: 20, requirement: 'browser' },
  { id: 'nfc', name: 'NFC/NTAG', category: 'lokal', technology: 'WebNFC (Check-In/Out)', accuracyM: 0.04, requirement: 'browser' },
  { id: 'akustik', name: 'Akustischer Chirp', category: 'lokal', technology: 'AudioContext-Ausgabe', accuracyM: 5, requirement: 'browser' },
  { id: 'magnetisch', name: 'Magnetometer', category: 'magnetisch', technology: 'Generic Sensor API', accuracyM: 0.5, requirement: 'browser' },
  // ── Global (API/Cloud) ──
  { id: 'findmy-apple', name: 'Apple Find My', category: 'global', technology: 'Apple-Cloud-API', accuracyM: 10, requirement: 'api-key' },
  { id: 'findmy-google', name: 'Google Find My', category: 'global', technology: 'Google-Cloud-API', accuracyM: 10, requirement: 'api-key' },
  { id: 'tile-amazon', name: 'Tile/Amazon', category: 'global', technology: 'Tracker-Cloud-API', accuracyM: 15, requirement: 'api-key' },
  { id: 'oem-clouds', name: 'OEM-Clouds', category: 'global', technology: 'VW/BMW-Connected-API', accuracyM: 5, requirement: 'api-key' },
  { id: 'wigle', name: 'WiGle.net', category: 'global', technology: 'BSSID→GPS-Datenbank', accuracyM: 30, requirement: 'api-key' },
  // ── Satellit ──
  { id: 'gps', name: 'GPS/GNSS', category: 'satellit', technology: 'Geolocation API (GPS/GLONASS/Galileo)', accuracyM: 5, requirement: 'browser' },
  { id: 'ntn', name: 'NTN Direct-to-Cell', category: 'satellit', technology: 'Starlink-Direct-to-Cell', accuracyM: 50, requirement: 'hardware' },
  // ── Sub-GHz ──
  { id: 'helium', name: 'Helium (LoRaWAN)', category: 'subghz', technology: 'Helium-Netzwerk-API', accuracyM: 100, requirement: 'api-key' },
  { id: 'aprs', name: 'APRS', category: 'subghz', technology: 'Amateurfunk 144,800 MHz', accuracyM: 100, requirement: 'hardware' },
  // ── Urban ──
  { id: 'oepnv', name: 'ÖPNV-Tracking', category: 'urban', technology: 'Bus/Bahn-BSSID', accuracyM: 10, requirement: 'api-key' },
  { id: 'ladesaeulen', name: 'E-Ladesäulen', category: 'urban', technology: 'Open Charge Map', accuracyM: 10, requirement: 'api-key' },
  { id: 'laternen', name: 'Smarte Laternen', category: 'urban', technology: 'Open-Data-Sensoren', accuracyM: 15, requirement: 'api-key' },
  { id: 'paketstationen', name: 'Paketstationen', category: 'urban', technology: 'DHL/Amazon-API', accuracyM: 5, requirement: 'api-key' },
  { id: 'wetterstationen', name: 'Wetterstationen', category: 'urban', technology: 'Netatmo/Luftdaten', accuracyM: 50, requirement: 'api-key' },
  { id: 'ais-adsb', name: 'AIS/ADS-B', category: 'urban', technology: 'Schiffe/Flugzeuge', accuracyM: 100, requirement: 'api-key' },
  // ── Optisch / Biometrie (nur mit Consent + Schlüssel) ──
  { id: 'webcams-yolo', name: 'Webcams + YOLO', category: 'optisch', technology: 'Objekterkennung', accuracyM: 50, requirement: 'api-key' },
  { id: 'reid', name: 'Re-Identification', category: 'optisch', technology: 'Farb-/Texturanalyse', accuracyM: 50, requirement: 'api-key' },
  { id: 'facenet', name: 'FaceNet/OpenFace', category: 'biometrie', technology: 'Gesichtserkennung', accuracyM: 50, requirement: 'api-key' },
];

export const REQUIREMENT_LABELS: Record<SourceRequirement, string> = {
  browser: 'läuft real im Gerät',
  'api-key': 'API-Schlüssel erforderlich',
  native: 'native Brücke erforderlich',
  hardware: 'dedizierte Hardware erforderlich',
};

export interface SourceAvailability {
  sourceId: string;
  available: boolean;
  reason: string;
}

/**
 * Ehrliche Verfügbarkeitsprüfung der Browser-Quellen.
 * API-/Native-/Hardware-Quellen werden mit ihrer echten Anforderung
 * gemeldet (nicht als verfügbar).
 */
export function detectSourceAvailability(): SourceAvailability[] {
  const nav: any = typeof navigator !== 'undefined' ? navigator : {};
  const win: any = typeof window !== 'undefined' ? window : {};

  return ROLLERGUARD_SOURCES.map((def) => {
    if (def.requirement !== 'browser') {
      return {
        sourceId: def.id,
        available: false,
        reason: REQUIREMENT_LABELS[def.requirement],
      };
    }
    switch (def.id) {
      case 'gps':
        return {
          sourceId: def.id,
          available: Boolean(nav.geolocation),
          reason: nav.geolocation ? 'Geolocation API verfügbar' : 'Geolocation nicht verfügbar',
        };
      case 'ble':
        return {
          sourceId: def.id,
          available: Boolean(nav.bluetooth),
          reason: nav.bluetooth ? 'Web Bluetooth verfügbar' : 'Web Bluetooth nicht verfügbar',
        };
      case 'wifi-probe':
        return {
          sourceId: def.id,
          available: Boolean(nav.connection) || typeof nav.onLine === 'boolean',
          reason: 'Network Information API',
        };
      case 'nfc':
        return {
          sourceId: def.id,
          available: Boolean(win.NDEFReader),
          reason: win.NDEFReader ? 'WebNFC verfügbar' : 'WebNFC nicht verfügbar',
        };
      case 'magnetisch':
        return {
          sourceId: def.id,
          available: Boolean(win.Magnetometer),
          reason: win.Magnetometer ? 'Magnetometer-API verfügbar' : 'Magnetometer-API nicht verfügbar',
        };
      case 'akustik':
        return {
          sourceId: def.id,
          available: Boolean(win.AudioContext || win.webkitAudioContext),
          reason: 'AudioContext verfügbar',
        };
      default:
        return { sourceId: def.id, available: false, reason: 'Unbekannte Quelle' };
    }
  });
}
