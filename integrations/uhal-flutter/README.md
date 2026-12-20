# UHAL Automotive OS – Flutter-Integration (Referenz + buildbares Skelett)

Diese Dateien sind die **Flutter-Seite** der Integration
„UHAL Automotive OS × AgentDock“ (E-Mobility Service Werkstatt,
Honeywell CT45P-X0N, Android 11). Sie gehören in das separate
UHAL-Flutter-Projekt und werden in diesem Repository als
Referenz/Vertrag mit versioniert — der Build dieses Repositories
(React + Vite + Capacitor → APK) kompiliert sie nicht.

**Stand 2026-08-26:** Das Projekt ist ein **buildbares Skelett**
(`pubspec.yaml`, `lib/main.dart`, `test/`) — mit Flutter SDK:
`flutter pub get && flutter test && flutter build apk`.
Die MethodChannel-Implementierung (`android/UhalChannelRegistrar.kt`)
muss im Zielprojekt registriert werden.

## Dateien

| Datei (Zielpfad im UHAL-Projekt) | Zweck |
|---|---|
| `lib/features/ai_agent/data/datasources/agentdock_bridge.dart` | MethodChannel-Bridge `com.uhal.agentdock` |
| `lib/features/ai_agent/presentation/providers/agentdock_provider.dart` | Riverpod-Provider/Notifier/Use-Cases |
| `lib/features/ai_agent/presentation/pages/agentdock_screen.dart` | AgentDock-UI (Fahrzeug-, Workflow-Auswahl) |
| `lib/core/hardware/hardware_bridge.dart` | MethodChannel-Bridge `com.uhal.hardware` (BLE/USB/CAN/WiFi/NFC/ADB/mDNS) |
| `lib/core/hardware/uhal_ble_adapter.dart` | Stitch-kompatibler BLE-Adapter auf Basis des gemeinsamen Hardware-Vertrags |
| `lib/core/hardware/hardware_provider.dart` | Riverpod-Provider für Hardware-Zugriff |

## Voraussetzungen im UHAL-Projekt

- `flutter_riverpod`
- Flutter SDK mit `services` und `material`

Die benötigten projektinternen Hilfsdateien sind in dieser Referenz jetzt
enthalten und können direkt übernommen werden. Zusätzlich registriert
`android/UhalChannelRegistrar.kt` beide MethodChannels zentral im Flutter-
Android-Host; die Registrierung liefert für noch nicht injizierte Treiber
gezielt `NATIVE_REQUIRED` statt einen falschen Erfolg:

- `lib/core/utils/logger.dart` mit `AppLogger`
- `lib/app/theme/app_colors.dart` (`AppColors.primary/success/error`)
- `lib/app/theme/app_dimensions.dart` (`AppDimens.sm/md/lg/radiusSm`)

Die UI enthält keine voreingetragenen Fahrzeug- oder Gerätedaten mehr. Vor
einem Workflow muss eine reale Fahrzeug-ID eingegeben werden.

## MethodChannel-Vertrag

Die Web-APK dieses Repositories implementiert dieselbe API in
TypeScript (`src/lib/agentdock/AgentDock.ts`), d. h. beide Plattformen
teilen einen Vertrag:

### `com.uhal.agentdock`

| Methode | Argumente | Ergebnis |
|---|---|---|
| `executeNode` | `nodeType`, `command`, `parameters` | `{ success, data, error? }` |
| `executeWorkflow` | `workflowName`, `parameters` | `{ success, workflow, results, ... }` |
| `executeTool` | `toolName`, `parameters` | `{ success, data, error? }` |
| `createSession` | `vehicleId`, `metadata` | Das serialisierte `AgentSession`-Objekt: `{ sessionId, vehicleId, createdAt, metadata, history, closedAt? }` (kein `{ success, ... }`-Wrapper) |
| `getSession` | `sessionId` | Session-Objekt oder `null`, wenn nicht vorhanden |
| `closeSession` | `sessionId` | `bool` (direkte Rückgabe von `SessionManager.closeSession`) |
| `runEvaluation` | `agentId`, `evaluationType`, `parameters` | Evaluations-Report |

### `com.uhal.hardware`

BLE (`bleScan/bleConnect/bleDisconnect/bleReadCharacteristic/bleWriteCharacteristic/bleSubscribeNotifications`),
USB (`usbList/usbConnect/usbDisconnect/usbRead/usbWrite`),
CAN (`canListInterfaces/canConnect/canReadPid/canSendMessage`),
WiFi (`wifiScan/wifiConnect/wifiDisconnect/wifiStatus`),
NFC (`nfcReadTag/nfcWriteTag`), ADB (`adbConnect/adbDisconnect/adbShell/adbLogcat`),
mDNS (`mdnsDiscover`) sowie Rückrufe `onHardwareStatus`, `onDeviceDiscovered`, `onTelemetry`. Der BLE-Adapter verwendet zusätzlich `com.uhal.hardware/events` als `EventChannel`; bis zur Treiber-Injektion endet ein Listener explizit mit `NATIVE_REQUIRED`. Methodenaufrufe und Event-Stream geben native Fehler (einschließlich `NATIVE_REQUIRED`) an die UI weiter, statt sie als leere Hardware-Ergebnisse zu tarnen.

## Angepasste Stellen gegenüber der Ursprungsspezifikation

1. `agentdock_provider.dart`: `AgentDockUseCases` ist lokal definiert
   (kein separater `domain/usecases`-Import), damit die Datei eigenständig kompiliert.
2. `agentdock_screen.dart`: `import 'dart:convert';` ergänzt (JsonEncoder).

## Registrierung im Flutter-Android-Host

In `MainActivity.configureFlutterEngine` des separaten UHAL-Projekts:

```kotlin
UhalChannelRegistrar.register(flutterEngine.dartExecutor.binaryMessenger)
```

Danach werden die realen Treiber an dieser Stelle injiziert. Für BLE sind
Android-12+-Berechtigungen (`BLUETOOTH_SCAN` und `BLUETOOTH_CONNECT`) sowie
ein echter `BluetoothLeScanner` erforderlich. Für Android 11 und älter sind
die Legacy-Berechtigungen mit `maxSdkVersion="30"` zu deklarieren; für
standortgebundene BLE-Scans ist zusätzlich `ACCESS_FINE_LOCATION` bis API 30
erforderlich. Beispiel für das Manifest des Zielprojekts:

```xml
<uses-permission android:name="android.permission.BLUETOOTH"
    android:maxSdkVersion="30" />
<uses-permission android:name="android.permission.BLUETOOTH_ADMIN"
    android:maxSdkVersion="30" />
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"
    android:maxSdkVersion="30" />
<uses-permission android:name="android.permission.BLUETOOTH_SCAN"
    android:usesPermissionFlags="neverForLocation" />
<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
```

Die Laufzeit-Berechtigungen `BLUETOOTH_SCAN`/`BLUETOOTH_CONNECT` müssen auf
Android 12+ vor dem Scan bzw. Verbindungsaufbau angefragt werden; für ältere
Geräte gilt die jeweilige Legacy-Laufzeitberechtigung. CAN/USB/ADB/WiFi/NFC/mDNS
benötigen jeweils den passenden Host-Treiber. Bis zur Treiber-Injektion melden
die registrierten Methoden `NATIVE_REQUIRED`; die Flutter-Referenz liefert
keine simulierten Hardware-Ergebnisse.

Details: [`../../docs/uhal-agentdock-integration.md`](../../docs/uhal-agentdock-integration.md)
