# 🚀 UHAL AUTOMOTIVE OS × AGENTDOCK – Integration

**E-Mobility Service Werkstatt | Honeywell CT45P-X0N | Android 11**

AgentDock ist ein TypeScript-basiertes Framework für KI-Agenten mit
Node-basierter Architektur. Diese Integration bindet es vollständig an
UHAL Automotive OS an — lauffähig in der Web-APK dieses Repositories
(`src/lib/agentdock/`, UI über Button **🚗 UHAL**) und als Referenz für
die UHAL-Flutter-App (`integrations/uhal-flutter/`).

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

## Hinweise zur Implementierung

- Hardware-/Netzwerk-Zugriffe laufen in der Web-APK **deterministisch
  gemockt** (WebView ohne native BLE/CAN-Rechte); die Tool-Antworten
  entsprechen dem Produktionsformat. Für echte Hardware dient die
  Flutter-Bridge (`integrations/uhal-flutter/`) mit MethodChannels zur
  UHAL-Abstraktionsschicht des CT45P-X0N.
- `FactoryResetWorkflow` verlangt einen Hardware-Token (`token` in den
  Workflow-Parametern, `token_verifier` prüft Level ≥ 3).
- Sessions werden je Fahrzeug angelegt und mit Audit-Historie geführt
  (`SessionManager.record`).
- Nach jedem Workflow-Lauf erzeugt die UI zusätzlich einen
  Evaluations-Report (`EvaluationRunner`, Score ≥ 85 = bestanden).

## Nächste Schritte

1. **Flutter-Seite ins UHAL-Projekt übernehmen** (Dateien unter
   `integrations/uhal-flutter/lib/`), MethodChannel-Handler nativ
   implementieren (Android/Kotlin auf CT45P-X0N).
2. **Produktions-Treiber anbinden**: BLE via FlutterBluePlus, USB via
   usb-serial, CAN via externem Adapter (SLCAN), WiFi via WifiManager.
3. **Signierte APKs** für den Rollout: Keystore-Secrets setzen
   (siehe `BUILD_INSTRUCTIONS.md`).
