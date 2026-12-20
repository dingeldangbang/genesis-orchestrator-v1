# RollerGuard production MQTT TLS

Production Compose requires a CA-signed certificate/key and Mosquitto password file. None are committed. Plaintext host port 1883 is loopback-only; external clients use TLS on 8883.

1. Create `rollerguard-backend/mqtt/certs/server.crt` (full chain), `server.key`, and `ca.crt`. The certificate SAN must match the client DNS name; keep the key mode 0600.
2. Create `rollerguard-backend/mqtt/passwd` interactively with `mosquitto_passwd`; use a unique long password. Set matching `MQTT_USERNAME`/`MQTT_PASSWORD`, plus required `SECRET_KEY`/`CORS_ORIGINS` in `deploy/.env`.
3. Start with `docker compose --env-file deploy/.env -f rollerguard-backend/docker-compose.prod.yml -p rollerguard-prod up -d --build`; restrict inbound 8883 with the host firewall.
4. Configure and run the monitor with the supplied `MQTT_HOST`, `MQTT_PORT=8883`, `MQTT_TLS=1`, `MQTT_CA_FILE`, and credentials. TLS requires CA validation and auth; it fails closed if CA/auth is missing. Validate connection, subscriptions, and alert flow from a trusted client.

Compose health checks only required broker files, not certificate trust/authentication or remote reachability. The compose profile passes TLS configuration but does not itself launch the standalone monitor; validate actual service orchestration before deployment.
