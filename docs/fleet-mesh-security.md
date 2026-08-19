# 🛰️ Flotte, Mesh & Sicherheit (honeyKart-Integration)

Reale Umsetzung der honeyKart-Abschnitte **vor** dem Geplant-Marker:
BLE-Token-Anbindung, Plug-and-Play-Mesh, Spionage-Erkennung („Mach kein
Auge") und Geräte-Provisionierung. UI: Button **🛰️ Flotte** im Header.

**Grundprinzip:** keine erfundenen Geräte, Scans oder Messwerte — alle
Funktionen arbeiten mit realen Eingaben (QR/CSV-Payloads, Advertising-
Bytes, Operator-Messwerte, Mesh-Nachrichten). Native-only-Zugriffe melden
die echte Anforderung (`com.uhal.hardware`).

## 1. BLE-Token-Anbindung (`fleet/tokenPayload.ts`)

| Funktion | Umsetzung |
|---|---|
| **Advertising-Parser (0x0059)** | Company ID + ACCEL_X/Y/Z (int16, ±2 g/16384 LSB) + Batterie (%) — echte Byte-Dekodierung |
| **Bewegungsstatus** | Betrag der Beschleunigung vs. 1 g (Schwellwert) |
| **Advertising-Intervalle** | 1 s Normalbetrieb · 500 ms Bewegung · 5 s Standby (batterieoptimiert) |
| **QR-Anbindung** | JSON-Payload mit Pflichtfeld-Validierung, MAC-Prüfung, **TTL** (zeitlich begrenzte Codes) |
| **Bulk-Import** | CSV (`token_id,mac,name,pairing_code,…`) mit Zeilen-Fehlerbericht |
| **Polar H10** | Heart-Rate-Measurement (0x2A37) nach Bluetooth-SIG-Format: BPM, Sensor-Kontakt, RR-Intervalle (1/1024 s) + **RMSSD** als HRV-Kennzahl |

## 2. Plug-and-Play-Mesh (`fleet/meshEngine.ts`)

- **JOIN_ME-Erkennung:** Knoten registrieren sich ohne Konfiguration
- **Flood-Fill** mit Hop-Counting (`maxHops`) und **TTL**
- **Deduplizierung** über Nachrichten-IDs
- **Store-and-Forward:** wartende Nachrichten werden persistiert und bei
  Erscheinen des Peers zugestellt
- **Transport-Strategien** (batterieoptimiert): Low Power / Balanced /
  Max Performance / Emergency mit echten Scan-/Advertise-Profilen

## 3. „Mach kein Auge" – Spionage-Erkennung (`fleet/spyGuard.ts`)

Dreistufige Pipeline (Spezifikation):

1. **Netzwerk-Erkennung:** Geräte-Namen gegen Verdachtsmuster prüfen
   (CAM, IP-CAM, HIDDEN, SPY, WYZE, …) + Whitelist/Blacklist
2. **Sensor-Erkennung:** Magnetfeld-Anomalien (Schwellwert 50 µT),
   IR-Sichtung und Linsenreflexion (Operator-Inspektion)
3. **Multi-Sensor-Fusion:** gewichtete Evidenz → Bedrohungsstufe
   (niedrig/mittel/hoch/kritisch) + empfohlene Maßnahmen

Dokumentierte Erkennungsraten: Netzwerk 70–85 % · Magnetfeld 50–70 % ·
IR/Linse 60–80 % · Fusion > 85 %. **Beweissicherung** über Audit-Log.

> **Rechtlicher Rahmen (Kurzfassung):** Verdecktes Filmen verletzt das
> allgemeine Persönlichkeitsrecht (Art. 1/2 GG), § 201a/§ 184k StGB und
> die DSGVO. Abwehrmaßnahmen müssen **verhältnismäßig** sein; Beweise
> sind zu sichern. **Aktive Unterbindung** (Deauth-Frames, Beacon-Spam,
> Reconnect-Flooding) ist funkrechtlich genehmigungspflichtig (RED/ETSI,
> FCC) und wird von der App **nicht automatisiert** — sie bleibt eine
> dokumentierte Admin-/Native-Funktion für autorisierte Tests im eigenen,
> freigegebenen Netzwerk.

## 4. Geräte-Provisionierung (`fleet/provisioning.ts`)

| Gerätetyp | Konfiguration |
|---|---|
| **BLE_TOKEN** | Advertising-Intervall (100 ms–10 s), TX Power (−20…+4 dBm), Batterie-Typ |
| **POLAR_H10** | Messintervall (1–100 Hz), Device Name |
| **MATTER** | Netzwerk-Credentials (Wi-Fi/Thread), Fabric |
| **GENERIC_BLE** | GATT-basiert |

Erkennung des Gerätetyps aus dem QR-Payload, Schema-Validierung und
Erzeugung einer **GATT-Schreibliste** (Device Name 0x2A00, vendor-
Characteristics). Das Schreiben erfolgt über die reale BLE-Brücke.

## 5. Räumliche Erweiterungen (`src/lib/spatial/`)

| Modul | Inhalt |
|---|---|
| `dedupe.ts` | Voxel-Grid-Downsampling, Distanz-Dedupe, Gebäude-Fingerprint (Mehrfach-Scan-Erkennung), Diff-Analyse (nur neue Bereiche) |
| `clustering.ts` | DBSCAN (räumliche Gruppierung) + Merkmalsextraktion (Geometrie) |
| `scenarios.ts` | Szenario-Engine mit Avataren: **Rot = Feind, Grün = Freund, Grau = Zivilisten**; Avatare sind immer Live-only (DSGVO) |
| `progressGate.ts` | Kartierungsfortschritt nur aus korrelierten Netzwerkdaten (Konfidenz-Schwelle), Lücken bleiben offen |
| `geo.ts` | Geo↔Meter-Projektion, Geo-Zentroid, Web-Mercator/OSM-Tile-Mathematik (offline, keine externen Tile-Dienste) |
| `handshake.ts` | BLE→UWB-Interaktion (Discovery → Intent → Ranging → Aktion → Released) mit echten Schwellwerten; **DS-TWR** aus vier Laufzeitmessungen |
| `public/sw.js` + `pwa.ts` | Web **Periodic Background Sync** (feature-detected) für Offline-Cache-Pflege |

## 6. Native-only (aktive Anforderung statt Simulation)

| Funktion | Warum | Zuständigkeit |
|---|---|---|
| 2nd-BLE-Parallelbetrieb, Wi-Fi Staging, OEMConfig | Honeywell-Systemfunktionen | CT45P-Systemebene |
| Magnetometer-Rohdaten, Kamera-IR-Scan | Sensor-APIs im Hintergrund nicht verfügbar | Native Brücke / manuelle Inspektion |
| Deauth/Beacon-Spam/Flooding | Genehmigungspflichtig | Nur dokumentiert, nicht automatisiert |
| OSM-Tile-Anzeige | Offline-First, keine externen Dienste | Native Karten-App (OSMDroid) |
