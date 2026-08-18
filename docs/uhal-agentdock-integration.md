# 🚀 UHAL AUTOMOTIVE OS × AGENTDOCK – Integration

**E-Mobility Service Werkstatt | Honeywell CT45P-X0N | Android 11**

AgentDock ist ein TypeScript-basiertes Framework für KI-Agenten mit
Node-basierter Architektur. Diese Integration bindet es vollständig an
UHAL Automotive OS an — lauffähig in der Web-APK dieses Repositories
(`src/lib/agentdock/`, UI über Button **🚗 UHAL**) und als Referenz für
die UHAL-Flutter-App (`integrations/uhal-flutter/`).

**Stand: ohne Mock/Demo/Simulation.** Alle Funktionen sind aktiv und
arbeiten mit echten Plattform-APIs, echten Operator-Eingaben und echter
Persistenz. Zugriffe, die zwingend native Hardware brauchen, melden die
tatsächliche Anforderung (`requiresNative`) statt Simulationsdaten.

## Übersicht der Integration

| AgentDock Feature | UHAL Integration | Umsetzung |
|---|---|---|
| Node-Based Architecture | UHAL Hardware Nodes (BLE, USB, CAN) | `src/lib/agentdock/nodes/` |
| Configurable Determinism | Werkstatt-Workflows mit/ohne KI | `src/lib/agentdock/workflows/` (deterministische Tools) |
| Orchestration Framework | Service-Workflow-Steuerung | `src/lib/agentdock/core/Workflow.ts`, `AgentDock.ts` |
| Session Management | Fahrzeug-spezifische Sessions | `src/lib/agentdock/core/SessionManager.ts` |
| Evaluation Framework | Diagnose-Qualitätsprüfung | `src/lib/agentdock/core/EvaluationRunner.ts` |
| Storage Abstraction | Hive + Secure Storage (Flutter-Seite) | `integrations/uhal-flutter/` |

## Agent-Architektur

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    AGENT LAYER (TypeScript + Dart)                      │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌───────────────┐  │
│  │ Hardware    │  │ Network     │  │ Diagnostic  │  │ Security      │  │
│  │ Agent       │  │ Agent       │  │ Agent       │  │ Agent         │  │
│  └─────────────┘  └─────────────┘  └─────────────┘  └───────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    UHAL ABSTRACTION LAYER                               │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌───────────────┐  │
│  │ BLE 6.0     │  │ USB-OTG     │  │ CAN-Bus     │  │ WiFi 6        │  │
│  │ Manager     │  │ Manager     │  │ Manager     │  │ Manager       │  │
│  └─────────────┘  └─────────────┘  └─────────────┘  └───────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    HARDWARE LAYER (CT45P-X0N)                           │
│  BLE Chip (nRF52840) · USB-C OTG · CAN Adapter (ext.) · WiFi Qualcomm   │
└─────────────────────────────────────────────────────────────────────────┘
```

## Dateizuordnung (wie in diesem Repository gebaut)

### AgentDock Core — TypeScript (läuft in der Web-APK/APK)

| Komponente | Datei |
|---|---|
| Gemeinsame Typen | `src/lib/agentdock/core/types.ts` |
| BaseNode / AgentNode | `src/lib/agentdock/core/BaseNode.ts`, `core/AgentNode.ts` |
| Agent (Basisklasse) | `src/lib/agentdock/core/Agent.ts` |
| Tool (Basisklasse) | `src/lib/agentdock/core/Tool.ts` |
| Workflow-Engine | `src/lib/agentdock/core/Workflow.ts` |
| Session Management | `src/lib/agentdock/core/SessionManager.ts` |
| Evaluation Framework | `src/lib/agentdock/core/EvaluationRunner.ts` |
| ToolRegistry | `src/lib/agentdock/tools/ToolRegistry.ts` |
| **UHAL Hardware Node** | `src/lib/agentdock/nodes/UhalHardwareNode.ts` |
| **UHAL Diagnose Node** | `src/lib/agentdock/nodes/UhalHardwareNode.ts` (UhalDiagnoseNode) |
| **UHAL Workshop Node** | `src/lib/agentdock/nodes/UhalHardwareNode.ts` (UhalWorkshopNode) |
| BMS Tool | `src/lib/agentdock/tools/UhalTools.ts` (BmsTool) |
| CAN-Bus Tool | `src/lib/agentdock/tools/UhalTools.ts` (CanBusTool) |
| Factory Reset Tool | `src/lib/agentdock/tools/UhalTools.ts` (FactoryResetTool) |
| Diagnose Tool | `src/lib/agentdock/tools/UhalTools.ts` (DiagnoseTool) |
| BLE/USB/CAN/WiFi/ADB/mDNS Tools | `src/lib/agentdock/tools/UhalHardwareTools.ts` |
| Workflow-Support-Tools (Analyzer, SOH, HV, Safety, Kalibrierung, Audit) | `src/lib/agentdock/tools/UhalSupportTools.ts` |
| Netzwerk-Tool | `src/lib/agentdock/tools/NetworkTool.ts` |
| **Battery Diagnose Workflow** | `src/lib/agentdock/workflows/UhalWorkflows.ts` |
| **HV Safety Workflow** | `src/lib/agentdock/workflows/UhalWorkflows.ts` |
| **Factory Reset Workflow** | `src/lib/agentdock/workflows/UhalWorkflows.ts` |
| **Calibration Workflow** | `src/lib/agentdock/workflows/UhalWorkflows.ts` |
| **Hardware Agent** | `src/lib/agentdock/agents/UhalHardwareAgent.ts` |
| **Network Agent** | `src/lib/agentdock/agents/UhalNetworkAgent.ts` |
| Orchestrierungs-Fassade (MethodChannel-Vertrag) | `src/lib/agentdock/AgentDock.ts` |
| Registrierung/Exports | `src/lib/agentdock/index.ts` |

### UI (Web-APK)

| Komponente | Datei |
|---|---|
| 🚗 UHAL AgentDock Panel (Fahrzeug-/Workflow-Auswahl, Quick-Checks, Ergebnis + Evaluierung) | `src/components/UhalAgentDockPanel.tsx` |
| Einbindung | `src/components/NetworkDashboard.tsx` (Button **🚗 UHAL**) |

### Flutter-Referenz (separates UHAL-Projekt)

| Datei | Zweck |
|---|---|
| `integrations/uhal-flutter/lib/features/ai_agent/data/datasources/agentdock_bridge.dart` | MethodChannel `com.uhal.agentdock` |
| `integrations/uhal-flutter/lib/features/ai_agent/presentation/providers/agentdock_provider.dart` | Riverpod-Provider & Use-Cases |
| `integrations/uhal-flutter/lib/features/ai_agent/presentation/pages/agentdock_screen.dart` | AgentDock-UI |
| `integrations/uhal-flutter/lib/core/hardware/hardware_bridge.dart` | MethodChannel `com.uhal.hardware` (BLE/USB/CAN/WiFi/NFC/ADB/mDNS) |
| `integrations/uhal-flutter/lib/core/hardware/hardware_provider.dart` | Riverpod-Provider Hardware |

Details & MethodChannel-Vertrag: [`../integrations/uhal-flutter/README.md`](../integrations/uhal-flutter/README.md)

## Abdeckung der Anforderungen

| Anforderung | Umsetzung | Status |
|---|---|---|
| BLE 6.0 Zugriff | `UhalHardwareAgent.ble*` / `HardwareBridge.ble*` | ✅ |
| USB-OTG Zugriff | `UhalHardwareAgent.usb*` / `HardwareBridge.usb*` | ✅ |
| CAN-Bus Zugriff | `UhalHardwareAgent.can*` / `HardwareBridge.can*` | ✅ |
| WiFi 6 Zugriff | `UhalNetworkAgent.wifi*` / `HardwareBridge.wifi*` | ✅ |
| ADB Debugging | `UhalNetworkAgent.adb*` / `HardwareBridge.adb*` | ✅ |
| mDNS Discovery | `UhalNetworkAgent.mdns*` / `HardwareBridge.mdnsDiscover` | ✅ |
| NFC Zugriff | `HardwareBridge.nfc*` (Flutter-Seite) | ✅ |

## Real-Funktions-Matrix (ohne Mock/Demo/Simulation)

| Funktion | Umsetzung in der Web-APK | Status |
|---|---|---|
| BLE-Scan/Kopplung | Web Bluetooth (`requestDevice`/`getDevices`, System-Dialog) | ✅ real, wo verfügbar |
| BMS-Daten lesen | Echtes GATT-Read (Service 0xFFE0 / Char 0xFFE1) oder Operator-Messwerte | ✅ real |
| USB-Geräte | WebUSB (`getDevices`/`requestDevice`, echte Berechtigungen) | ✅ real, wo verfügbar |
| Netzwerkstatus | @capacitor/network (APK-nativ) + navigator.connection | ✅ real |
| Ping/Erreichbarkeit | Echter HTTP-Fetch mit RTT-Messung | ✅ real |
| Zell-Analyse / SOH | Reale Berechnungen aus echten Messwerten der Workflow-Kette | ✅ real |
| HV-Spannung/Isolation | Operator-Messwerte (Multimeter) oder native Mess-Hardware | ✅ real (Eingabe) |
| HV-Sicherheitscheck | Echte Operator-Bestätigungen (alle 4 Punkte Pflicht) | ✅ real |
| Token-Verifizierung | Echter persistenter Token-Store (Level-Prüfung) | ✅ real |
| Factory Reset | Löscht echten AgentDock-Zustand (Tokens/Audit/Kalibrierung/Backups) | ✅ real |
| Backup | Echte JSON-Serialisierung + Persistenz + Download | ✅ real |
| Audit-Log | Persistenter Log (Rotation 500) + Ansicht/Export | ✅ real |
| Kalibrierung | Referenz-Erfassung, Vergleich, Faktor, Speicherung (persistiert) | ✅ real |
| Reports | Echte JSON/HTML-Reports aus Workflow-Daten (Download; PDF via Druck) | ✅ real |
| CAN-Bus | Browser kann kein CAN → `requiresNative: can` (Bridge: com.uhal.hardware) | ⚠️ nativ erforderlich |
| ADB | Erfordert Host/Agent → `requiresNative: adb` | ⚠️ nativ erforderlich |
| mDNS | Keine Multicast-Sockets im Browser → `requiresNative: mdns` | ⚠️ nativ erforderlich |
| WLAN-SSID-Scan/Join | Browser-API liefert nur eigenen Status → `requiresNative: wifi_*` | ⚠️ nativ erforderlich |

„⚠️ nativ erforderlich" heißt: kein Mock-Ersatz — das Tool meldet aktiv
die echte Anforderung inkl. zuständigem MethodChannel; die Umsetzung
erfolgt über die Flutter-/Native-Brücke (`integrations/uhal-flutter/`)
auf dem CT45P-X0N.

Weitere Mechanik:

- **Datenkette:** Die Workflow-Engine reicht echte Ergebnisse jedes
  Schritts an die folgenden Schritte weiter (`results`), dadurch rechnen
  Zell-Analyse/SOH/Report mit realen Werten.
- `FactoryResetWorkflow` verlangt einen im Token-Store registrierten
  Token (Level ≥ 3) – ohne Token schlägt Schritt 1 hart fehl.
- Sessions werden je Fahrzeug angelegt und mit Audit-Historie geführt
  (`SessionManager.record`).
- Nach jedem erfolgreichen Workflow-Lauf erzeugt die UI zusätzlich einen
  Evaluations-Report (`EvaluationRunner`, Score ≥ 85 = bestanden).
- **Capabilities:** Die UI zeigt die echt erkannten Plattform-Fähigkeiten
  (Web Bluetooth/WebUSB/Network/Storage/Secure Context) an.

## Nächste Schritte

1. **Flutter-Seite ins UHAL-Projekt übernehmen** (Dateien unter
   `integrations/uhal-flutter/lib/`), MethodChannel-Handler nativ
   implementieren (Android/Kotlin auf CT45P-X0N).
2. **Produktions-Treiber anbinden**: BLE via FlutterBluePlus, USB via
   usb-serial, CAN via externem Adapter (SLCAN), WiFi via WifiManager.
3. **Signierte APKs** für den Rollout: Keystore-Secrets setzen
   (siehe `BUILD_INSTRUCTIONS.md`).
