# DinGelSchwinG v3.0 – Agent Console (Desktop, Python/CustomTkinter)

Chat-zentrierte Agenten-Steuerung für Netzwerk- und Systemadministration:

- 💬 **Chat-Bereich** – Messenger-Stil, Markdown-lite (fett/kursiv/Code/Listen), Enter zum Senden
- 🔘 **6 frei belegbare Aktionsbuttons** – per Chat belegen (`"Belege Button 3 mit dem Skript network_scan.py"`) oder manuell in den Einstellungen
- 📡 **Status-Panel** – Geräte, Clients, Workflows, Testverbindungen, Systemlast (Live via WebSocket `/ws/status` + Polling, mit ehrlichem leerem Offline-Zustand)
- 🛠️ **Skripte-Galerie** – CRUD + eingebauter Editor, Testen/Ausführen mit Timeout, RBAC (nur `admin` darf löschen)
- ⚙️ **Einstellungen** – Systeminstruktionen (System-Prompt), Modell-Backend, Button-Belegung
- 🧠 **Eingebettetes Lightweight-Modell** – Qwen2.5-0.5B-Instruct (GGUF ~400 MB) oder Ollama/OpenAI-kompatibel; ohne LLM läuft eine deterministische Skill-Engine (immer funktionsfähig)

## Installation & Start

```bash
pip install -r requirements.txt        # customtkinter (+ optional websocket-client)
python main.py                          # Login (admin / admin)
```

## Agent-Modi (Systemanweisung konfigurierbar)

Der Agent arbeitet in **konfigurierbaren Modi** – Wechsel unter
**Einstellungen → System**, der Text der Systemanweisung ist dort direkt editierbar:

| Modus | Beschreibung |
|---|---|
| **A: Normaler Chat** | Allgemeine verbindliche Systemanweisung (Anforderungsanalyse, Pflichtprozess, Code-Regeln, Kommunikation) |
| **B: ADB-Aktion** | ADB-spezialisierte Anweisung (USB/WiFi · Pentesting · Rescue · Backup). Eigene ADB-Skills (`skillz_adb.md`). **Pflicht-Freigabeprozess:** Bei risikobehafteten Aktionen wird zuerst ein Umsetzungsplan vorgelegt – erst nach „freigeben“ wird das vollständige, ausführbare Skript erzeugt (in `data/scripts/adb_*.sh`). |
| **Benutzerdefiniert** | Eigene Anweisung frei definierbar |

Dateien: `data/system_instruction_chat.txt`, `data/system_instruction_adb.txt`,
`data/system_instruction_custom.txt` (wird beim Speichern angelegt), `data/skillz_adb.md`.

Beispiel-Dialog Modus B:
```
» erstelle ein adb backup skript
  📋 Umsetzungsplan (Modus B – ADB-Aktion: backup) … Vor Ausführung ist deine
     ausdrückliche Freigabe erforderlich. Antworte mit „freigeben“.
» freigeben
  ✅ Skript erstellt: adb_backup_20260812_103000.sh (Pfad: data/scripts/…)
```

## Modell einbinden (optional)

**Variante A – eingebettetes GGUF-Modell (empfohlen):**

```bash
pip install llama-cpp-python
python tools/download_model.py          # lädt Qwen2.5-0.5B-Instruct Q4_K_M (~400 MB) nach data/models/
```

Danach in der GUI: **Einstellungen → Modell → Auto** (erkennt das Modell automatisch).

**Variante B – Ollama:**

```bash
ollama pull qwen2.5:0.5b                # oder ollama pull qwen2.5
```

In der GUI: Einstellungen → Modell → `ollama`.

**Variante C – OpenAI-kompatible API:** Einstellungen → Modell → `openai` + Key/URL.

Ohne Modell antwortet der Agent mit der eingebauten Skill-Engine (offline, deterministisch).

## Tests

```bash
python -m unittest discover -s tests -v     # 23 Tests, ohne GUI
```

## Backend-Anbindung

Für sofort aktive Live-Systemdaten ist ein lokaler Adapter enthalten:

```bash
python backend.py --host 127.0.0.1 --port 5000
python main.py
```

`backend.py` liefert ausschließlich den realen Hostnamen, den lokalen
Erreichbarkeitsstatus und die Betriebssystem-Messwerte aus `/proc` bzw. der
OS-Last. Es gibt keine Demo-Geräte und keine synthetischen Workflows. Für
BLE/USB/CAN/ADB-Geräte wird die produktive UHAL-/Discovery-Bridge an dieselben
API-Endpunkte angebunden.

Die Konsole fragt die konfigurierte Backend-URL ab
(`/api/devices`, `/api/clients`, `/api/workflows`, `/api/tests`, `/api/system`,
WebSocket `/ws/status`). Ist kein Backend erreichbar, zeigt die Konsole einen
ehrlichen leeren Offline-Zustand (erkennbar an „offline“ in der Status-Bar).

## Projektstruktur

```
desktop/
├── main.py                 # Login + Hauptfenster
├── views/                  # chat, dashboard, scripts, settings, status_panel
├── utils/                  # agent, api_client, ws_client, status_manager,
│                           # script_executor, skill_loader, model_backend, config
├── tools/download_model.py # GGUF-Download (Qwen2.5-0.5B-Instruct)
├── data/
│   ├── skillz.md           # Skill-Definitionen (vom Agenten geladen)
│   ├── system_instruction.txt
│   └── scripts/            # Skripte-Galerie (network_scan.py, backup_config.sh, …)
└── tests/                  # Headless-Tests (23)
```

## Chat-Beispiele

```
» zeige alle Geräte
» scannen 192.168.1.0/24
» wer ist eingeloggt?
» belege Button 3 mit dem Skript network_scan.py
» exportiere das Log als csv
» leere den Cache
» hilfe
```
