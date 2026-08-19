# 🧠 Detaillierte Spezifikation: Erkennung & Unterscheidung von Wänden und Menschen

Reale Umsetzung in `src/lib/spatial/discrimination.ts` (UI im Panel
**🗺️ 3D-Raum**, Live-Ansicht, Karte „Erkennung & Unterscheidung").

**Grundprinzip:** Klassifikation ausschließlich aus echten Messwerten
(Geometrie + Sensorfusion). Ohne ausreichende Messwerte wird ehrlich
`unknown` zurückgegeben — es werden keine Objekte erfunden. Personen und
Tiere bleiben Live-only (DSGVO, Durchsetzung in der Persistenz).

## 1. Merkmale & Schwellwerte (aus der Spezifikation)

### Geometrie & Kontext

| Objekttyp | Erkennungsmerkmale | Farbe | Gespeichert? |
|---|---|---|---|
| Wand | flach (< 0.3 m Höhe), großflächig (≥ 2 m²), statisch | Grau | ✅ |
| Boden/Decke | flach (< 0.1 m Höhe), horizontal, ≥ 0.5 m² | Grau | ✅ |
| Möbel | kompakt, unbewegt, Volumen > 0.2 m³ | Grau | ✅ |
| Elektronisches Gerät | BLE/Wi-Fi/UWB-Signatur | Blau | ✅ (anonymisiert) |
| Person | Höhe 1.2–2.2 m, Verhältnis < 0.7, bewegt | Grün | ❌ NIE |
| Tier | Höhe < 1.2 m, Verhältnis > 0.5, bewegt | Grün | ❌ NIE |
| Ausgang/Fenster | geometrische Öffnung | Rot | ✅ |

### Person vs. Tier (Unterscheidungsmerkmale)

| Merkmal | Person | Tier |
|---|---|---|
| Höhe | 1.2–2.2 m | < 1.2 m |
| Breite/Höhe | ~0.4–0.6 | variabel (~0.7–1.0) |
| Geschwindigkeit | 0.5–2.0 m/s (Gehen), bis 5.0 m/s (Rennen) | 0.5–8.0 m/s |
| mmWave-Atemfrequenz | **0.15–0.4 Hz** (Brust) | **0.3–1.5 Hz** (kleine Tiere) |
| Thermische Signatur | **~36.5 °C** (35.5–37.2) | **37.5–39.5 °C** (Hund/Katze) |

## 2. Algorithmus (Entscheidungsbaum + Sensorfusion)

1. **Elektronische Signatur?** → `device` (Konfidenz 0.95)
2. **Geometrische Öffnung?** → `exit` (0.90)
3. **Statische Struktur** (unbewegt): Fläche/Höhe/Volumen-Schwellen →
   `floor` (0.85) / `wall` (0.85) / `furniture` (0.80)
4. **Bewegte Objekte:** Geometrie-Baum (Höhe + Verhältnis) vergibt
   gewichtete Kriterien-Punkte für Person bzw. Tier:
   - Geometrie-Kriterium: 1.0 Punkt
   - Geschwindigkeit im Band: 0.5 Punkte
   - Atemfrequenz im Band (mmWave): **2.0 Punkte** (stärkstes Merkmal)
   - Thermik im Band: 1.5 Punkte
5. **Konfidenz** = erfüllte Punkte / anwendbare Punkte (reale Rechnung).
   Ab **0.6** gilt die Klasse als erkannt, bei Gleichstand gewinnt Person
   nur mit höherer Konfidenz.
6. Zu wenige/uneindeutige Messwerte → `unknown` (keine Rate-Antwort).

## 3. UI-Bedienung (Panel 🗺️ 3D-Raum → Live-Ansicht)

Messwerte je nach verfügbarer Sensorik eintragen:

- **Höhe (m), Breite/Höhe-Verhältnis** – aus LiDAR/Punktwolke oder Maßband
- **bewegt sich** + **Tempo (m/s)** – aus Tracking
- **Atem (Hz)** – mmWave-Radar (stärkstes Unterscheidungsmerkmal)
- **Temperatur (°C)** – Thermalsensor
- **Fläche/Volumen** – für Wand/Boden/Möbel-Klassifikation

Ergebnis: Klasse, Konfidenz und **nachvollziehbare Evidenz-Liste**
(jedes erfüllte Kriterium wird genannt). Bei `person`/`animal` wird
explizit angezeigt: **nicht persistierbar (DSGVO)**.

## 4. TinyML-Erweiterung (Status: Geplant)

Die KI-basierte Unterscheidung per TinyML-Modell (MobilenetV3,
`person_tier_classifier.tflite`, Punktwolke → 32×32×3-Tensor →
[Person, Tier, Unbekannt], Schwelle 0.6) gehört zum **Geplant-Abschnitt**
der Spezifikation und ist in dieser Version bewusst nicht enthalten. Die
regelbasierte Sensorfusion oben ist vollständig aktiv.

## 5. Datenschutz (verbindlich)

- Personen/Tiere: ausschließlich Live-View, **niemals** Persistenz/Export
  (hart durchgesetzt in `SpatialStore.addVoxel` und `filterForExport`)
- Geräte: anonymisiert (SHA-256) gespeichert
- Löschpflicht nach Sitzungsende für alle Live-Daten
