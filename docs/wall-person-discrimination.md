# 🧠 Detaillierte Spezifikation: Erkennung & Unterscheidung von Wänden und Menschen

Zwei reale Umsetzungsebenen (UI im Panel **🗺️ 3D-Raum**):

1. **Merkmalsbasierte Klassifikation** (`src/lib/spatial/discrimination.ts`) —
   arbeitet mit Einzel-Merkmalen (Höhe, Verhältnis, Atem, Thermik …)
2. **3D-Punktwolken-Pipeline** (`src/lib/spatial/wallPerson.ts`) —
   PCA-Planarity, RANSAC-Ebenenextraktion, Zylinderfilter, Plausibilitätsprüfung

**Grundprinzip:** Klassifikation ausschließlich aus echten Messwerten.
Ohne ausreichende Messwerte wird ehrlich `unknown` zurückgegeben — es
werden keine Objekte erfunden. Personen und Tiere bleiben Live-only
(DSGVO, Durchsetzung in der Persistenz).

---

## A. Merkmalsbasierte Klassifikation (`discrimination.ts`)

### Merkmale & Schwellwerte

| Objekttyp | Erkennungsmerkmale | Farbe | Gespeichert? |
|---|---|---|---|
| Wand | flach (< 0.3 m Höhe), großflächig (≥ 2 m²), statisch | Grau | ✅ |
| Boden/Decke | flach (< 0.1 m Höhe), horizontal, ≥ 0.5 m² | Grau | ✅ |
| Möbel | kompakt, unbewegt, Volumen > 0.2 m³ | Grau | ✅ |
| Elektronisches Gerät | BLE/Wi-Fi/UWB-Signatur | Blau | ✅ (anonymisiert) |
| Person | Höhe 1.2–2.2 m, Verhältnis < 0.7, bewegt | Grün | ❌ NIE |
| Tier | Höhe < 1.2 m, Verhältnis > 0.5, bewegt | Grün | ❌ NIE |
| Ausgang/Fenster | geometrische Öffnung | Rot | ✅ |

### Person vs. Tier

| Merkmal | Person | Tier |
|---|---|---|
| Höhe | 1.2–2.2 m | < 1.2 m |
| Breite/Höhe | ~0.4–0.6 | variabel (~0.7–1.0) |
| Geschwindigkeit | 0.5–2.0 m/s, bis 5.0 m/s | 0.5–8.0 m/s |
| mmWave-Atemfrequenz | **0.15–0.4 Hz** | **0.3–1.5 Hz** |
| Thermische Signatur | **~36.5 °C** (35.5–37.2) | **37.5–39.5 °C** |

**Algorithmus (Entscheidungsbaum + Sensorfusion):** Elektronische Signatur →
`device`; Öffnung → `exit`; statische Struktur → `floor`/`wall`/`furniture`;
bewegte Objekte erhalten gewichtete Kriterien-Punkte (Geometrie 1.0,
Tempo 0.5, **Atem 2.0**, Thermik 1.5). Konfidenz = erfüllte / anwendbare
Punkte, erkannt ab 0.6. Zu wenige Messwerte → `unknown` (keine Rate-Antwort).

---

## B. 3D-Punktwolken-Pipeline (`wallPerson.ts`)

Dreistufige Klassifikation zur Trennung planarer Strukturen (Wände) von
volumetrischen (Menschen). Referenz: Yoon et al. (2020).

### Stufe 1 — Geometrische Vorverarbeitung

- **Voxel-Grid-Filter** (0.05 m): Zell-Mittelpunkte, reduziert Rauschen
- **Höhenfilter** (Z-Achse 0.5–2.5 m)
- **Euklidisches Clustering** (0.2 m, min. 10 Punkte; DBSCAN)

### Stufe 2 — Geometrische Klassifikation (PCA & RANSAC)

**Planarity Score** aus den Eigenwerten der Kovarianzmatrix
(λ₁ ≥ λ₂ ≥ λ₃, zyklische Jacobi-Rotation):

```
P = (λ₂ − λ₃) / λ₁        (0 = nicht planar, 1 = vollständig planar)
```

| Distanzkategorie | Schwelle |
|---|---|
| Nah / Mittel (< 20 m) | > 0.60 → Wand |
| Weit (> 20 m) | > 0.53 → Wand |

`P > Schwelle` → **Wand**, `P < Schwelle` → **Mensch-Kandidat**.

**RANSAC-Ebenenextraktion** (bis zu 20 dominante Ebenen, deterministisch
über seeded-mulberry32) + **Wand-Dilation** (0.15 m) und Entfernung der
Wand-Buffer-Punkte aus den Mensch-Kandidaten.

### Stufe 3 — Kontextuelle & dynamische Validierung

- **Zylinderfilter** (Radius 0.35 m, Höhe 2.5 m) um den Cluster-Zentroid;
  Kandidat bleibt nur, wenn ≥ 50 % der Punkte im Zylinder liegen
- **Plausibilitätsprüfung**: Höhe 0.5–2.5 m · Breite ≤ 1.0 m ·
  Volumen ≥ 0.1 m³ · Sphärizität (min./max. Ausdehnung) ≥ 0.3
- **Optionale Bewegungs-Evidenz** (reale Messwerte): Doppler > 0.2 m/s
  oder Atem 0.15–0.4 Hz erhöht die Konfidenz; explizit statisch senkt sie

### Grenzfälle

| Problem | Lösung |
|---|---|
| Person direkt vor Wand | RANSAC mit Dilation (0.15 m Buffer) |
| Mehrere Personen nebeneinander | Bewegungs-Evidenz zusätzlich |
| Dünne Trennwand | Planarity > Schwelle → korrekt Wand |
| Person in Hocke | Zylinderfilter erfasst dennoch |
| Große Personen (> 2.2 m) | Zylinderhöhe 2.5 m bietet Toleranz |

### UI-Bedienung (Karte „🧱 Wand vs. Mensch")

Punktwolke als `x y z` pro Zeile (Meter) einfügen → **Analysieren**.
Ergebnis: Anzahl Wand-Cluster / Mensch-Kandidaten mit Planarity-Score und
Konfidenz, plus Punktzahlen nach Voxel- und Höhenfilter. Mensch-Kandidaten
werden als **NUR Live-View (DSGVO)** gekennzeichnet.

---

## C. Datenschutz (verbindlich)

- Personen/Tiere: ausschließlich Live-View, **niemals** Persistenz/Export
  (hart durchgesetzt in `SpatialStore.addVoxel`, `filterForExport` und
  `filterForView(mode='persisted')`)
- Geräte: anonymisiert (SHA-256) gespeichert
- Löschpflicht nach Sitzungsende für alle Live-Daten

## D. TinyML-Erweiterung (Status: Geplant)

Die KI-basierte Unterscheidung per TinyML-Modell (MobilenetV3,
`person_tier_classifier.tflite`) gehört zum **Geplant-Abschnitt** und ist
bewusst nicht enthalten. Beide regelbasierten Ebenen oben sind aktiv.
