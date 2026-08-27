## Zusammenfassung

<!-- Was ändert dieser PR und warum? 1–3 Sätze. -->

## Änderungsart

- [ ] Bugfix
- [ ] Feature
- [ ] Anbindung/Integration (Hardware/Backend)
- [ ] Berechtigungen/Regelwerk/RBAC berührt → Zusatzreview erforderlich
- [ ] Doku
- [ ] CI/Build
- [ ] Refactoring (kein Verhalten)

## Ehrlichkeits-Checklist (Projektstandard)

- [ ] Keine Mock-/Demo-Daten oder erfundene Messwerte (`docs/mock-removal.md`)
- [ ] Fail-closed-Verhalten erhalten (fehlende Hardware/Berechtigung = Verweigerung)
- [ ] Personen-/Tierdaten werden nicht persistiert (nur Live-View)
- [ ] Neue Berechtigungen sind im `AndroidManifest.xml` deklariert und begründet
- [ ] Serverseitige RBAC-Prüfung für neue Endpunkte (falls API berührt)

## Tests

- [ ] `npm test` (Vitest) grün
- [ ] `python tests/suite.py` / `stress.py` / `chain.py` grün (falls Backend berührt)
- [ ] `pytest` in `rollerguard-backend/` grün (falls RollerGuard berührt)
- [ ] `python -m unittest discover -s desktop/tests` (falls Desktop berührt)
- [ ] Manuell verifiziert auf: <!-- Gerät/Browser/APK -->

## Doku

- [ ] README/TODO/docs aktualisiert
- [ ] CHANGELOG.md ergänzt (bei nutzerrelevanten Änderungen)
