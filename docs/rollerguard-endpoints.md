# 🌐 RollerGuard Pro – Abfrageknoten, Muster & Offline-Methoden

Ergänzung zu [`rollerguard.md`](rollerguard.md): öffentliche
Abfrageknotenpunkte, rekursives Zeitmuster-Lernen, akustische Ortung,
NTAG-Logistik und die ehrliche Verfügbarkeit aller Kanäle.

> **Grundsatz:** Alles wird echt abgefragt oder ehrlich als
> „nicht verfügbar / Key erforderlich" gemeldet. Es werden keine
> Fundorte, Hersteller oder Positionen erfunden.

## 1. Öffentliche Abfrageknoten (UI-Tab „🌐 Knoten & Muster")

| Knoten | Funktion | Key | Umsetzung |
|---|---|---|---|
| **ip-api.com** | IP → Stadt/Land/Koordinaten/ISP | nein | **echter fetch** (App + Backend) |
| **api.maclookup.app** | MAC → Hersteller (OUI) | nein | **echter fetch** (App + Backend) |
| **WiGle.net** | BSSID → GPS | frei (Account) | als Key-Quelle registriert |
| **Google Geolocation API** | WLAN-Triangulation | Key | als Key-Quelle registriert |
| **Open Charge Map** | Ladesäulen-Standorte | Key | als Key-Quelle registriert |
| **Netatmo** | Wetterstationen | Key | als Key-Quelle registriert |

Der Button **„Erreichbarkeit prüfen"** testet die key-losen Knoten mit
echten HTTP-Anfragen (Status + Latenz). **„IP-Geolokalisierung"** und
**„Hersteller"** fragen ip-api.com bzw. maclookup.app real ab.

## 2. Rekursives Lernen Level 2: Zeitmuster

`src/lib/rollerguard/patterns.ts` zeichnet **echte Sichtungen** pro Gerät
auf (Zeit, Fund ja/nein, Quelle) und berechnet reale Statistiken:

- Fundrate gesamt, 24-Stunden-Buckets
- **Bestes Zeitfenster** (Stunde mit der höchsten Fundrate) — nur ab
  ≥ 5 Sichtungen, sonst ehrlich „zu wenig Daten"
- Konfidenz: niedrig (< 5) / mittel (5–19) / hoch (≥ 20 Sichtungen)

Der Agent speist jede Suche automatisch ein (`patternLearner.record`),
ebenso Alarm-Aktionen aus der Galerie.

## 3. Akustische Ortung (Chirp-Detektion)

`src/lib/rollerguard/acoustic.ts` nutzt **echtes WebAudio** (getUserMedia +
AnalyserNode-FFT): lauscht 2,5 s, ermittelt die dominante Frequenz und
erkennt eine Zielfrequenz (Standard 1200 Hz, ±80 Hz). Ohne
Mikrofon-Berechtigung wird ehrlich gemeldet, dass nicht gehört werden
kann. `chirpAndListen` kombiniert Senden (Hupe/Summer) + Hören.

## 4. NTAG/NFC Check-In/Check-Out

`src/lib/rollerguard/checkin.ts`: NTAG-Tokens sind passiv (0–4 cm) —
Ortung ist logisch über Stationen. **Echte Logik:** WebNFC wird gelesen,
wenn verfügbar; sonst werden manuelle Operator-Scans aufgezeichnet.
Der letzte Zustand je Tag bestimmt eingecheckt/ausgecheckt. Kein Scan
wird erfunden.

## 5. Individuelle Benachrichtigungen pro Gerät

Jedes Whitelist-Gerät hat **Alarmton (laut/leise/aus)** und
**Vibration**. Der Alarm-Button löst den Chirp entsprechend der
Einstellung real aus (WebAudio-Intensität) und vibriert über
`navigator.vibrate`, wenn aktiviert.

## 6. Offline-Ortungsmethoden (Ehrlichkeits-Matrix)

| Methode | Status in der Web-APK |
|---|---|
| BLE-Advertising/Beacons | ✅ Web Bluetooth (gekoppelte Geräte, real) |
| WLAN Probe Requests (Monitor Mode) | ⚠️ native Brücke erforderlich (WebView kann keinen Monitor-Mode) |
| Wi-Fi Direct / Ad-Hoc | ⚠️ native Brücke erforderlich |
| Akustischer Chirp | ✅ WebAudio (Senden + FFT-Hören, real) |
| NFC/NTAG | ✅ WebNFC wenn verfügbar, sonst manueller Check-In |
| VIN-Scan (QR/Barcode) | ✅ Kamera-Scan (html5-qrcode im Pairing-Panel) |
| Roller-BLE-Telemetrie (SoC/Firmware/Fehler) | ✅ über Web-Bluetooth-GATT, wenn das Gerät gekoppelt ist |
| Apple/Google Find-My-Crowdsourcing | ⚠️ API-Key/Account erforderlich |
| ESP32/LoRaWAN-Tracker | ⚠️ LoRa-Hardware + Gateway erforderlich |

## 7. Urbane Infrastruktur als Abfragepunkte

| Quelle | Methode | Status |
|---|---|---|
| ÖPNV (Bus/Bahn-BSSID) | BSSID → WiGle | Key-Quelle (registriert) |
| Bibliotheken/Eduroam | SNMP/Probe Requests | native Brücke |
| Einkaufszentren | iBeacon-Triangulation | native Brücke |
| Verkehrssensoren | Bluetooth Travel Time | Open-Data-API (Key) |
| Öffentliche Gebäude | SNMP (MAC-/ARP-Tabellen) | native Brücke |

Alle Methoden, die eine native Brücke oder einen Key erfordern, werden
im Quellen-Register ehrlich mit ihrer Anforderung geführt — niemals als
verfügbar simuliert.

## 8. Backend-Referenz

`rollerguard-backend/services/endpoints.py` implementiert dieselben
key-losen Abfragen host-seitig (httpx): `ip_geolocate()`,
`mac_oui_lookup()`.
