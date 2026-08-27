# Sicherheitsrichtlinie (Security Policy)

## Unterstützte Versionen

| Version | Unterstützung |
| ------- | ------------- |
| `main` / aktuelle Releases (`vX.Y.Z`) | ✅ aktiv |
| ältere Tags | ❌ keine |

## Schwachstellen melden

**Bitte keine Sicherheitslücken über öffentliche Issues melden.**

Stattdessen:

1. **Privater Meldeweg (bevorzugt):** GitHub → *Security* → *Report a vulnerability*
   (private Vulnerability Reporting dieses Repositories).
2. **Alternativ:** ein **privates Security-Advisory** über GitHub erstellen oder per
   E-Mail an den Repository-Inhaber (siehe Commit-Historie / Profil).

Bitte beschreiben:

- Betroffene Komponente (Web-App `src/`, Plattform-Backend `server/`,
  RollerGuard-Backend `rollerguard-backend/`, Desktop-Konsole `desktop/`,
  Android-APK `android/`)
- Schritte zur Reproduktion oder PoC
- Einschätzung der Auswirkung (Datenzugriff, Umgehung des Regelwerks/RBAC,
  Denial of Service)

**Antwortzeit:** Wir bemühen uns um eine erste Rückmeldung innerhalb von 7 Tagen.

## Sicherheitsarchitektur (Kurzreferenz)

- **Regelwerk & Zugangskontrolle:** `src/lib/regulation/` — Geofence (fail-closed),
  EDM-Gerätebindung (SHA-256), Kenntnisnachweis, Lockout, Audit-Trail.
- **RBAC:** Rollen L0–L5 mit Action-Matrix — clientseitig (`src/lib/regulation/rbac.ts`)
  und **serverseitig erzwungen** (`server/app.py`, inkl. WebAuthn für kritische
  Aktionen, Replay-Schutz, Rate-Limiting, SQLite-Guard).
- **Produktivbetrieb:** siehe `docs/production-backend.md` (argon2, PostgreSQL,
  LDAP/OIDC) — Passwörter niemals im Klartext, Secrets ausschließlich über
  Umgebungsvariablen (`deploy/.env.example`).
- **Datenschutz:** Personen-/Tierdaten nur Live-View, niemals persistiert
  (Details: `docs/88p3dkart-integration.md`, DSGVO Art. 15/17-Export/-Löschung).

## Hart codierte Grenzen

- Keine Test-/Demo-Zugangsdaten in Produktion (`docs/mock-removal.md`).
- Software-Bindungen (BLE/USB/Geofence) verhalten sich **fail-closed**: ohne
  echten Nachweis kein Zugang — niemals „aus Sicherheitsgründen deaktiviert“.
