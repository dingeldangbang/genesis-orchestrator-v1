# Repository delivery checklist (current working tree)

This is a verification aid for the current checkout, not a claim that every item is production-ready. Check actual diffs and runtime configuration before deploying. Existing earlier-session changes are also present and uncommitted.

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
- [x] Setup scripts and integration checker are present; inspect local output and secrets before applying repairs.

## Checks run in this workspace
- [x] Frontend Vitest: 116 tests passed.
- [x] RollerGuard pytest: 32 tests passed.
- [x] Platform server integration suite: 19 checks passed.
- [x] Type-check, lint, Python compilation and `git diff --check` passed.
- [ ] Docker production deployment, Playwright browser tests, Android build, real MQTT TLS, and Galaxy S10 Duos tests were not run.
