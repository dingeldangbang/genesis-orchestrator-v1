# 🔐 Regelwerk & Zugangskontrolle (EDM-Gerät)

Das EDM-Gerät (Honeywell CT45P-X0N) ist in der Benutzung **stark
reglementiert**: Die Nutzung ist auf das **Betriebsgelände** beschränkt —
eine Nutzung darüber hinaus ist nicht möglich. Es gibt **keine einfache
Benutzbarkeit durch Dritte**: zuerst müssen das EDM-Gerät gebunden und
die Kenntnis der Nutzung nachgewiesen werden, bevor das Programm
verwendbar ist.

Umsetzung in `src/lib/regulation/` (real, fail-closed, keine Simulation):

## Voraussetzungen für die Nutzung (alle zwingend)

| # | Voraussetzung | Umsetzung | Modul |
|---|---|---|---|
| 1 | **Betriebsgelände** | Geofence mit echter `navigator.geolocation`-Position, Haversine-Distanz, Genauigkeitsprüfung; ohne Fix/Berechtigung → Zugriff verweigert | `geofence.ts` |
| 2 | **EDM-Gerätebindung** | Bindung per echtem BLE-Pairing oder Werks-Gerätecode + echter Laufzeit-Kennung (Capacitor-UUID/Browser-Hash), SHA-256-Bindung; Präsenznachweis bei jeder Vollprüfung | `deviceBinding.ts` |
| 3 | **Kenntnisnachweis** | Einweisungs-Test (8 Fragen zu den Betriebsregeln, ≥ 80 %), Zertifikat mit SHA-256-Prüfsumme, 12 Monate gültig | `knowledge.ts` |

Ohne alle drei Nachweise bleibt die App gesperrt; die Vollprüfung wird
im **Zugangs-Gate** (`src/components/RegulationGate.tsx`) vor dem
Dashboard erzwungen.

## Sicherheitsmechanismen

- **Fail-closed:** fehlende Positionsquelle, verweigerte Berechtigung,
  ungenaue Fixes (> Geländeradius), nicht gebundenes Gerät oder
  abgelaufener Kenntnisnachweis → Zugriff verweigert.
- **Lockout:** 5 fehlgeschlagene Vollprüfungen innerhalb von 15 Minuten
  sperren den Zugang für 15 Minuten (echte Zeitstempel, persistiert).
- **Audit:** jedes Ereignis (Gelände konfiguriert, Gerät gebunden,
  Kenntnisnachweis, Zugang gewährt/verweigert, Lockout, Sitzungsende)
  wird persistiert und im Gate angezeigt.
- **Anonymisierung:** Bindungen werden als SHA-256-Gemisch gespeichert,
  keine Klartext-Ablage von Laufzeit-Kennungen.

## RBAC (ergänzt die im README dokumentierte, bisher fehlende Ebene)

Rollen-Hierarchie `guest(0) < operator(1) < service(2) < developer(3) <
expert(4) < emergency(5)` mit Action-Matrix (`rbac.ts`):

| Aktion | Mindestrolle |
|---|---|
| `app.view` | Gast (L0) |
| `devices.read` | Operator (L1) |
| `terminal.open`, `device.interactive` | Service (L2) |
| `dongle.flash`, `network.ssh` | Developer (L3) |
| `factory.reset`, `hv.workflow` | Expert (L4) |
| `emergency.override` | Notfall (L5) |

Nach bestandener Vollprüfung erhält die Sitzung die Rolle **Service (L2)**.
Die Fehler-Hierarchie `AppError/RbacError/NetworkError/DeviceError/
RegulationError` mit deutscher Nutzer-Meldung liegt in `errors.ts`.

## Erstkonfiguration (Inbetriebnahme auf dem Betriebsgelände)

1. **Gelände festlegen** (einmalig, durch Berechtigte): Zentrum per
   echter GPS-Position übernehmen oder Koordinaten eintragen, Radius setzen.
2. **EDM-Gerät binden:** Werks-Gerätecode eingeben oder echtes
   BLE-Pairing durchführen.
3. **Kenntnisnachweis ablegen:** 8 Fragen, ≥ 80 % erforderlich.
4. **Vollprüfung:** Standort + Gerätepräsenz + Kenntnisnachweis →
   Freischaltung; danach startet das Dashboard.

## Hinweis zu Innenräumen

Wo kein GPS-Fix möglich ist (Halle), verweigert der Standortnachweis den
Zugang — gewolltes Fail-closed-Verhalten. Abhilfe ist die Konfiguration
des Geländes mit ausreichend großem Radius und die Nutzung des
EDM-Präsenznachweises auf einem Gerät mit Netz-/WLAN-Positionsbestimmung
(aktive Standortbestimmung des CT45P über Mobilfunk/WLAN).
