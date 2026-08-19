# 🗺️ 88P3dKart – Räumliche Plattform (Integration)

Vollständige, **reale** Umsetzung der 88P3dKart-Spezifikation in der
Web-APK: Signalverarbeitung, Positionsalgorithmen, Multi-Sensor-Fusion,
Mesh-Synchronisation, Farbkodierung/Live-View, Persistenz und
DSGVO-Mechanik. UI über Button **🗺️ 3D-Raum**.

**Keine Simulationen:** Alle Algorithmen rechnen mit echten Eingaben
(Operator-Messwerte, persistierte Anker/Fingerprints/Kalibrierpunkte).
Was zwingend native Sensorik erfordert, meldet die tatsächliche
Anforderung statt Fantasiedaten.

## Modulübersicht (`src/lib/spatial/`)

| Modul | Inhalt | Status |
|---|---|---|
| `filters.ts` | Kalman-Filter (adaptive R-Anpassung aus Varianz), Median-, Moving-Average-, Hampel-Filter (MAD), LoRa-Kette | ✅ real |
| `pathloss.ts` | Log-Distance Path Loss (Standard A=−61.92 dBm, n=1.64), Distanz↔RSSI, echte Regressions-Kalibrierung aus Messpunkten | ✅ real |
| `positioning.ts` | Geschlossene Trilateration, Weighted Centroid (Fallback < 3 Anker), k-NN & Weighted-k-NN-Fingerprinting | ✅ real |
| `fusion.ts` | EKF 2D (konstante Geschwindigkeit) mit NIS-χ²-Gate (Inkonsistente Messungen werden verworfen, R adaptiv), Partikel-Filter mit systematischem Resampling | ✅ real |
| `correlation.ts` | Geräte-Korrelation: MAC (0.95), RSSI-Kreuzkorrelation (0.70), Jaccard auf Service-UUIDs (0.80), zeitliche Koinzidenz (0.65), Fuzzy-Fusion (Schwelle 0.85) | ✅ real |
| `sync.ts` | Random-Broadcast-Konsens (Konvergenz gegen Mittelwert), batterieoptimierte Scan-Intervalle (1 s/5 s/60 s/100 ms) | ✅ real |
| `sha256.ts` | Echte SHA-256 (crypto.subtle + reine TS-Implementierung) | ✅ real |
| `discrimination.ts` | Erkennung & Unterscheidung von Wänden/Menschen: Entscheidungsbaum + Sensorfusion (mmWave-Atem, Thermik, Geometrie), Konfidenz + Evidenz | ✅ real |
| `uwb.ts` | Wi-Fi RTT (d = RTT·c/2), UWB-TDoA (hyperbolische Least-Squares-Ortung), AoA-Triangulation, Fallback-Strategie (§5.3) | ✅ real (Rechnungen; Messwerte von Hardware/Operator) |
| `fixedpoint.ts` | Fixed-Point-Arithmetik Q16.16 für Embedded-Ziele (§6.1) | ✅ real |
| `float16.ts` | IEEE-Half-Komprimierung für Punktwolken (§4.2, 50 % Speicher) | ✅ real |
| `adaptive.ts` | Adaptives Rendering (FPS-Messung, Ziel 30→25→20→15) + Scan-Intervalle (§5.2/§6.3) | ✅ real |
| `colors.ts` | Farbschema (Grau/Blau/Grün/Rot/Gelb), Geometrie-Klassifikation (Person/Tier/Wand/Boden/Möbel), Persistierbarkeits-Regel | ✅ real |
| `persistence.ts` | Web-Umsetzung des SQLite-Schemas: Sessions, Voxel, Devices, Audit, Checkpoints (SHA-256), Retention, DSGVO-Auskunft/-Löschung | ✅ real |
| `exporters.ts` | Echte Dateierzeugung: PLY, OBJ, STL (ASCII), GLTF 2.0 (JSON + Base64-Buffer); IFC meldet native Anforderung | ✅ real |

## Farbkodierung & Datenschutz (verbindlich)

| Objekt | Farbe | Speicherung |
|---|---|---|
| Wände/Böden/Möbel | Grau `#888888` | ✅ persistiert |
| Elektronische Geräte | Blau `#4488FF` | ✅ anonymisiert (SHA-256, 10-cm-Raster) |
| Personen/Tiere | Grün `#44FF88` | ❌ **niemals** – nur Live-View (In-Memory) |
| Ausgänge/Fenster | Rot `#FF3333` | ✅ persistiert |
| Nutzer-Markierungen | Gelb `#FFCC00` | ✅ persistiert |

Der `SpatialStore` lehnt das Speichern von `person`/`animal`-Objekten
hart ab; Exporter filtern diese Typen zusätzlich.

## Positionierungs-Flow (UI „📍 Positionierung“)

1. Anker in der Karte setzen (echte Koordinaten, persistiert als Devices)
2. RSSI je Anker eingeben → **Kalman-Glättung** → Distanz über kalibriertes Pfadverlust-Modell
3. `▶ Position berechnen`: ≥ 3 Anker → geschlossene **Trilateration**, sonst **Weighted Centroid**; anschließend **EKF-Fusion** mit NIS-Gate
4. Alternativ: **Fingerprinting** – Fingerabdrücke an bekannten Positionen speichern (persistiert), Lokalisierung per Weighted k-NN (k=3)
5. Kalibrierung des Pfadverlust-Modells aus realen Messpunkten (lineare Regression über log-Distanz)

## Daten-Flow (UI „💾 Daten & DSGVO“)

- **Sessions**: starten/abschließen (Status active/completed)
- **Checkpoints**: SHA-256-Prüfsumme über Voxelbestand, Integritätsprüfung meldet echten Datenverlust
- **Retention**: Policy (7 Tage/50 Sessions/500k Voxel), echte Löschung + Nachweis im Audit
- **Export**: PLY/OBJ/STL/GLTF als echte Dateien (Download); IFC → native Anforderung
- **DSGVO Art. 15**: JSON-Auskunft aller gespeicherten Session-Daten
- **DSGVO Art. 17**: vollständige Löschung (Audit-Nachweis bleibt)
- **Anonymisierung**: MAC → `ANON_<sha256-16>`, Positionen 10-cm-Granularisierung

## Native-only (aktive Anforderung statt Simulation)

| Funktion | Warum | Zuständigkeit |
|---|---|---|
| LiDAR/mmWave/UWB-Rohdaten | Hardware-Sensoren | Native UHAL-Brücke (Flutter) |
| Wi-Fi RTT (802.11mc FTM) | Android-API `WifiRttManager` | Native Seite des CT45P |
| IFC-Export | Native IFC-Bibliothek | Host/Native |

Alle übrigen Bestandteile laufen real in der APK (Web-View).

## ✅ Integriert (bis einschließlich vor „Geplant")

Alle oben gelisteten Module plus: Pfadverlust-Kalibrierung, Hampel/
Median/Moving-Average, LoRa-Kette, Geräte-Korrelation (Fuzzy-Fusion),
Konsens-Synchronisation, Farbkodierung & DSGVO-Persistenz, Exporter,
Erkennung & Unterscheidung von Wänden/Menschen
([`wall-person-discrimination.md`](wall-person-discrimination.md)),
UWB-TDoA/AoA-/RTT-Berechnungen inkl. Fallback-Tabelle, Fixed-Point,
Float16, adaptives Rendering sowie **Flotte, Mesh & Sicherheit**
([`fleet-mesh-security.md`](fleet-mesh-security.md)): Token-Anbindung
(QR/CSV, Advertising-Parser 0x0059, Polar-H10-HRV), Plug-and-Play-Mesh
(JOIN_ME, Flood-Fill, TTL, Store-and-Forward), Spionage-Erkennung
(„Mach kein Auge", Multi-Sensor-Fusion, Beweissicherung), Provisionierung,
Deduplizierung, DBSCAN-Clustering, Szenario-Avatare, Geo-Projection,
BLE→UWB-Handshake (DS-TWR), Periodic Background Sync.

### Referenz: Ähnliche Open-Source-Projekte (Recherche)

| Projekt | Besonderheit | Nutzen |
|---|---|---|
| ODYX-VISUAL-SLAM | Komplett on-device, georeferenzierte 6-DoF-Pose | Architektur-Vorbild Offline-Fähigkeit |
| PALMS/PALMS+ | grundrissbasierte Lokalisierung ohne Infrastruktur | Ansatz für Grundriss-Lokalisierung |
| RTAB-Map | SQLite-Persistenz (WAL), DB-Recovery | Kern-Referenz Persistenz & Crash-Recovery |
| LightweightMR | leichte Mesh-Rekonstruktion (CVPR 2025) | Mesh-Generierung |
| threecrate | 6 Rekonstruktions-Algorithmen (Poisson, BPA, …) | Punktwolken-Verarbeitung |
| Dot3D / Arkavo Spatial | 100 % lokal, keine Cloud | Datenschutz-Vorbild |
| OpenPointClass | schnelle Punktwolken-Semantik | Semantik-Referenz |

## 🚧 Geplant (bewusst NICHT Teil dieser Version)

Gemäß Spezifikations-Abschnitt „Geplant" — erst nach Hardware-Anbindung
bzw. Modell-/Infrastruktur-Verfügbarkeit:

| Bestandteil | Abhängigkeit |
|---|---|
| TinyML-Classifier (MobilenetV3/DGCNN+Transformer, `person_tier_classifier.tflite`) | Modell-Datei + TFLite-Runtime auf dem Gerät |
| ESAM++ / SalsaNext Edge-Segmentierung | Modell + NPU/GPU-Anbindung |
| 3D-Szenenanalyse mit LLMs (3DGraphLLM, SplatTalk, Flame3D) | LLM-Modell on-device/lokal |
| Synchronisierte Übertragungen (Sub-µs, RTS-Slots) | Mesh-Firmware/Hardware-Zeitsynchronisation |
| Hierarchical Z-Buffer / GPU-Occlusion-Culling | Native GPU-Pipeline |
| Quadtree-Streaming mit Chunk-Loader (SQLite-WAL) | Native DB-Anbindung |
| Poisson-Rekonstruktion / Marching Cubes (Mesh-Generierung) | Rechenintensive native Bibliothek |
| UWB-TDoA/AoA-Messwerte live | UWB-Hardware (Berechnungen selbst sind bereits real umgesetzt, siehe `uwb.ts`) |
| EINS3D: luftgestützte 3D-Kartierung (Drohne) | Drohnen-Integration + 5G-Streaming |
| SmartResponse: semantischer Digitaler Zwilling mit KI-Annotation | KI-Modell + VR-Umgebung |
| Polar-H10-Einsatzszenarien (Stressmonitoring, Biofeedback) | Live-Sensorik + Einsatzkontext |
| Blackpool-/FH-OÖ-Multilayer-Mapping | Mehrschicht-Karten-Datenquellen |
| Vermarktung (TAK-Plugin, FirstNet, GSA, Messen) | Organisatorisch/zertifizierend |
| RTL-SDR/ADS-B-Luftraum (RTL-SDR V4, Nooelec, dump1090/tar1090) | SDR-Hardware + Dekodier-Software; rechtliche Prüfung |
| Mesh-CAT / Meshtastic-Lagebild-Verteilung | LoRa-Hardware + Mesh-Firmware |
| AES-256-GCM im TEE (QCS4290) | Native Keystore-/TEE-Anbindung |
