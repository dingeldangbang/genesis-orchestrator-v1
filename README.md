# DinGelSchwinG — Genesis Orchestrator v1.13.0

Plattform für Geräte-, Netzwerk-, Werkstatt-, räumliche und RollerGuard-Workflows: React-Web-App/PWA, Android-Projekt mit Capacitor, Python-Desktop-Konsole und optionale Backend-Dienste. **Die Funktionsbeschreibungen sind keine Aussage über Produktionsreife oder Hardware-Kompatibilität.** Android-/Play-Store-Build, reale MQTT-Verbindungen und ein Samsung Galaxy S10 Duos wurden in dieser Arbeitsumgebung nicht abschließend validiert.

- **Einsteiger-Installation:** [INSTALL_LAIEN.md](INSTALL_LAIEN.md)
- **Migration v1.12 → v1.13:** [MIGRATION.md](MIGRATION.md)
- **Datenschutz-/Play-Store-Prüfvorlage:** [docs/PRIVACY_AND_PLAY_STORE.md](docs/PRIVACY_AND_PLAY_STORE.md) — vor Veröffentlichung ausfüllen und prüfen lassen
- **Sicherheit:** [SECURITY.md](SECURITY.md)
- **Änderungsprotokoll:** [CHANGELOG.md](CHANGELOG.md)
- **Übergabe-/Validierungscheckliste:** [docs/DELIVERY_CHECKLIST.md](docs/DELIVERY_CHECKLIST.md)

## Schnellstart

Voraussetzungen für die Web-App: Node.js/npm. Python- und Android-Funktionen benötigen zusätzliche, jeweils dokumentierte Abhängigkeiten.

```bash
npm ci
npm run dev
```

Das Setup-Menü und die Diagnosebefehle sind im Repository-Skript dokumentiert:

```bash
chmod +x setup.sh tools/setup_wizard.py start.sh build.sh build-release.sh
./setup.sh
./setup.sh --wizard
./setup.sh --status
./setup.sh --doctor --fix
./setup.sh --check-e2e
python3 tools/check_integration.py
```

Unter Windows: `setup.bat`. Befehle können Plattformabhängigkeiten oder lokale Konfiguration voraussetzen; Diagnoseausgaben sorgfältig prüfen, bevor Änderungen übernommen werden.

## Architekturüberblick

| Dienst | Pfad / Port | Aufgabe und Hinweise |
|---|---|---|
| Frontend | `/`; Vite Dev :5173 | React-/Vite-Web-App und Capacitor-Frontend |
| Plattform-Auth/API | `/api/`; Flask :5000 | JWT mit `jti`-Widerruf, RBAC und WebAuthn-Flow; benötigt korrekt gesetzte Produktions-Secrets |
| Regelwerk-API | `/api/regulation/` | Serverseitige Gelände-Konfiguration und Prüfung client-gemeldeter Koordinaten; Koordinaten sind kein manipulationssicherer Standortnachweis |
| Terminal-Bridge | WebSocket :8765 | Serielle/SSH-Bridge; Hardware, Zugriffsrechte und sichere Netzwerkbereitstellung separat konfigurieren |
| Discovery | WebSocket :8766 | Geräte-/Netzwerkerkennung gemäß Host-Konfiguration |
| Status-Board | WebSocket :8767 | Statusmeldungen |
| RollerGuard | `/rg/`; FastAPI :8000 | API und optionale Ortungs-/Sichtungsdienste |
| Mosquitto | lokal :1883; TLS :8883 | Produktionskonfiguration unter `rollerguard-backend/docker-compose.prod.yml`; Zertifikate und Zugangsdaten sind selbst sicher bereitzustellen |
| Monitoring | `deploy/monitoring/` | Prometheus, Grafana, Loki und Alertmanager-Konfiguration |

Gateway-Routing und Header sind in [`deploy/nginx.conf`](deploy/nginx.conf) dokumentiert. Die sichere Konfiguration und Erreichbarkeit hängen von der jeweiligen Installation ab.

## Tests und Builds

```bash
npm run type-check
npm run lint
npm test
npx playwright install --with-deps chromium  # einmalig für lokale Browser-E2E-Tests
npm run test:e2e
.venv/bin/python -m pytest -q rollerguard-backend
.venv/bin/python tests/suite.py
```

Die aktive CI-Matrix liegt in `.github/workflows/ci.yml` (Frontend, Browser-E2E, Plattform-Backend, Desktop, RollerGuard, WASM und Konfigurationsprüfungen). Playwright-Konfiguration und E2E-Test liegen in `playwright.config.ts` und `tests/e2e/`; lokale E2E-Läufe benötigen Chromium. Android-Build-Anforderungen: JDK 17, Android SDK API 36, AGP 8.11 und Gradle 8.13; siehe [BUILD_INSTRUCTIONS.md](BUILD_INSTRUCTIONS.md) und `.github/workflows/build-apk.yml`. Build-Konfiguration allein ist keine Geräte- oder 16-KB-Laufzeitvalidierung.

## Dokumentation

- API: [`docs/openapi.yaml`](docs/openapi.yaml) · [`docs/rollerguard-endpoints.md`](docs/rollerguard-endpoints.md)
- WebSockets: [`docs/api-websockets.md`](docs/api-websockets.md)
- Hardware: [`docs/hardware-setup.md`](docs/hardware-setup.md)
- Monitoring: [`docs/monitoring.md`](docs/monitoring.md)
- Regelwerk: [`docs/regulation-access.md`](docs/regulation-access.md)
- Räumliche Verarbeitung: [`docs/88p3dkart-integration.md`](docs/88p3dkart-integration.md) · [`docs/wall-person-discrimination.md`](docs/wall-person-discrimination.md)
- Flotte/Mesh: [`docs/fleet-mesh-security.md`](docs/fleet-mesh-security.md)
- RollerGuard: [`docs/rollerguard.md`](docs/rollerguard.md) · [Provider-Adapter](docs/rollerguard-provider-adapters.md) · [MQTT TLS Einrichtung](docs/mqtt-tls.md)
- Desktop: [`desktop/README.md`](desktop/README.md)

## Lizenz und Support

MIT — siehe [`LICENSE`](LICENSE). Fehler und Fragen: <https://github.com/dingeldangbang/genesis-orchestrator-v1/issues>.
