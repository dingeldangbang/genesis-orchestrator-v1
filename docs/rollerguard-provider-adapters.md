# RollerGuard provider adapters

Provider calls are opt-in through credentials and configuration in `deploy/.env.providers.example` (copy selected values into the private `deploy/.env`). No credentials are included in this repository. Configuring a provider sends the requested device identifier and/or search area to that provider; operators must review consent, lawful basis, terms, retention and data-transfer requirements before enabling it. Webcam/biometric bridges remain disabled unless their explicit flags are set.

| Source | Adapter behavior |
|---|---|
| WiGLE | HTTPS v2 network search by BSSID, Basic authorization using the supplied API token |
| aprs.fi | HTTPS location query by callsign and API key |
| Open Charge Map | HTTPS POI query using `X-API-Key`; infrastructure count is context only and never a device-location hit |
| Netatmo | HTTPS public-weather query with bearer token; station count is context only |
| Helium | Configured HTTPS LNS/ChirpStack bridge, or fixed-host Helium wallet metadata; wallet metadata is not tracker GPS |
| Closed/vendor sources | Operator-provided HTTPS bridge (POST JSON contract in the env template); no vendor endpoint is invented |

Bridge URLs reject plain HTTP except literal `localhost` or loopback IP. URLs containing credentials/query strings, non-loopback HTTP hosts, malformed responses and out-of-range coordinates fail closed. This URL policy is not a substitute for network egress restrictions or operator control of bridge configuration.

Tests use `httpx.MockTransport` and make no external requests. They validate request construction and defensive handling, not provider account access, current provider policy, live API availability, or end-to-end device tracking. Review the providers' current documentation before production use.
