# Repository delivery checklist (current working tree)

This is a verification aid for the current checkout, not a claim that every item is production-ready. Check actual diffs and runtime configuration before deploying. Some environment validation is unavailable in this workspace.

## Server and security
- [x] `server/token_revocation.py`; wired from `server/app.py` (JWT `jti` checked on authenticated requests; `/api/logout` revokes it).
- [x] `server/regulation_api.py`; registered in `server/app.py` (authenticated status, L4+ premises update, coordinate/accuracy validation and audited fail-closed geofence check).
- [x] `server/webauthn_service.py`, `server/init_admin.py`, and `server/common.py` exist in the current tree; review environment-specific WebAuthn RP/origin, bootstrap admin and secrets before deployment.
- [ ] Trusted device/EDM binding enrollment and knowledge-proof verification are not implemented by the regulation API. The binding table is informational only; do not treat it as a verified binding.
- [ ] Client-reported location does not prove physical presence or device integrity.

## RollerGuard and MQTT
- [x] `rollerguard-backend/services/source_manager.py` reads latest matching MQTT sighting from the configured SQLite DB; unavailable DB/schema returns no sighting.
- [x] `rollerguard-backend/services/mac_alert_monitor.py` supports opt-in TLS with mandatory CA verification and paired credentials.
- [x] `rollerguard-backend/docker-compose.prod.yml`, `docs/mqtt-tls.md`, and ignored local certificate/password paths are present.
- [ ] Production certificate provisioning, firewall rules, broker/client connection, service orchestration and end-to-end sighting-to-API flow require deployment verification. Compose does not launch the standalone monitor automatically.

## Frontend and test additions
- [x] `src/components/SetupWizard.tsx` includes `src/components/WebAuthnCard.tsx`; logout requests server revocation before clearing the local token.
- [x] `src/lib/fleet/meshEngine.test.ts`, `src/lib/spatial/discrimination.test.ts`, `src/lib/spatial/wallPerson.test.ts`, and `src/lib/rosetta/rosettaConverter.test.ts` are present.
- [x] `tests/e2e/setup-wizard.spec.ts` and `playwright.config.ts` are present; Playwright browser execution remains unverified.
- [x] `src/components/Scene3D.tsx` has resource/reduced-motion safeguards. `src/config/systemInstructions.ts` uses SHA-256 rescue checksums and creates backup subdirectories.
- [x] `docs/PRIVACY_AND_PLAY_STORE.md` is a template only; operator review and accurate declarations remain required.

## Android, CI and setup
- [x] Android Gradle files target API 36 with AGP 8.11.0 / Gradle 8.13; `.github/workflows/build-apk.yml` contains API 36, signing, package/target and zipalign checks.
- [ ] Android release build, APK signature/alignment checks on a produced artifact, Play submission and physical-device compatibility are not validated here.
- [x] `.github/workflows/ci.yml` is the active pinned CI matrix; `deploy/ci/ci.yml` is a reference mirror. CI execution for these newly activated jobs is pending the next GitHub run.
- [x] Setup scripts and integration checker are present; inspect local output and secrets before applying repairs.

## Checks run in this workspace
- [x] Frontend lint/type-check/build passed; Vitest: 119 tests passed (including login/logout route regression tests).
- [x] RollerGuard pytest: 50 tests passed; PTY helper tests: 2 passed; desktop unittest: 30 passed.
- [x] Platform server integration suite: 23 checks passed on rerun; stress suite: 800 auth requests, zero observed errors; chain suite: 56 checks passed. First suite attempt had a transient connection drop during the rate-limit case.
- [x] Python syntax, shell syntax, YAML/JSON parsing passed. `npm audit fix` refreshed compatible lockfile dependencies.
- [ ] Playwright browser run remains unverified because Chromium is not installed in this environment; CI installs Chromium. npm audit still reports vulnerabilities requiring major dependency upgrades (see the audit note below).
- [ ] Dependency follow-up: `npm audit` still reports 22 vulnerabilities (4 critical, 3 high, 15 moderate); `npm audit --omit=dev` reports 4 (3 high, 1 moderate). Remaining production paths include Transformers/sharp, i18next and tar. Their advisory fixes require major or dependency-chain upgrades; do not force-update without model/i18n/Capacitor regression testing.
- [ ] `setup.sh --status` reports missing `SECRET_KEY`, uninitialized DB and inactive services; local setup wizard was not run because it would create local credentials/secrets.
- [ ] Docker, Java/Android SDK, promtool, wasm-pack, Flutter SDK and attached hardware are unavailable here. Production deployment, Play Store/APK verification, real MQTT TLS, FIDO2 authenticator and Galaxy S10 Duos testing remain unverified.
