# Privacy & Google Play Data Safety — working template

> **Not legal advice or a completed Play declaration.** The operator/data controller must verify every item against the shipped build, backend logs, deployment, SDKs, destinations, retention and subprocessors. Fill every bracket and obtain privacy/legal review before release. Current repository capabilities are not evidence that a feature is enabled or that data is never transmitted.

## Controller and contact
- Controller: `[legal name]`
- Address: `[postal address]`
- Privacy contact / DPO: `[contact]`
- App / privacy-policy URL: `[public HTTPS URL]`
- Effective date and version: `[date / version]`

## Data inventory to validate

| Potential data | Capability / purpose | Storage and recipients to verify | Choice / retention to document |
|---|---|---|---|
| Precise location | Geofence and location/lookup features | Browser/app storage, configured API and external lookup; inspect network captures | Permissions, retention, deletion and optionality |
| Nearby device/Bluetooth identifiers and signal data | Pairing, registry and scans | Local registry and any configured backend; hashing/pseudonymization is not anonymization | Pairing, retention, export/deletion |
| QR/camera, NFC, microphone/sensor inputs | Optional scan/check-in/acoustic features | Confirm transmission/retention in release build | Just-in-time permissions and exact retention |
| Account identifiers and authentication | Optional platform login | Email and Argon2 password hash in server SQLite; JWT/session in clients; assess backups/logs | Account lifecycle, access, deletion |
| Spatial records and device positions | Spatial sessions and live object discrimination | Inspect exact persistence/export paths; non-persistence of person/animal in some paths is not blanket assurance | Session/export/delete behavior |
| Diagnostics and logs | Audit and service logging | App/device storage, server DB, Docker/monitoring; review access | Retention and access controls |

## Play Data Safety review checklist
- [ ] Inspect all runtime permissions and manifest declarations in the actual release artifact.
- [ ] Record outbound hosts, APIs, CDN, map tiles and model downloads; assess request contents and transport encryption.
- [ ] Review backend, RollerGuard, MQTT, Prometheus, Grafana, Loki and Alertmanager, backups and operator access separately.
- [ ] Review third-party SDKs, analytics/crash reporting, ads, identifiers and diagnostics in the exact build.
- [ ] Decide using Play's current definitions whether data is collected/shared, ephemeral, encrypted, optional, deletable, and disclose accurately.
- [ ] Ensure policy and Console answers match the tested release build and production configuration.
- [ ] Check target SDK requirements at submission time; this template does not certify compliance.

## Data subject requests
Insert verified access, correction, export, deletion, objection, contact and response-time procedures: `[operational process]`. In-app deletion does not ensure deletion from server logs, backups or third parties.
