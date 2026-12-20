# WebSocket-Protokolle (v1.13.0)

Plattform-WebSockets verwenden das Diskriminatorfeld `type` und erhalten das JWT über `?token=<JWT>`. Produktion ausschließlich über `wss://`. Einheitliche Fehlerantworten haben die Form `{ "type": "error", "code": "…", "message": "…" }`.

## Terminal-Bridge — Port 8765

Client sendet `{ "op": "open", "kind": "serial|ssh", "target": "…" }`, danach optional `input`, `resize` (SSH) und `close`. Server sendet `opened`, Base64-`data`, `error` oder `closed`. Mindestrollen: seriell L2, SSH L3. Serial- und SSH-Zugriff müssen serverseitig eingeschränkt sein.

## Discovery — Port 8766

Mindestrolle L1. Der Server sendet initial `{ "type": "snapshot", "nodes": [] }`, danach `update` mit `node` oder `remove` mit `id`. Client kann `{ "op": "rescan" }` senden. Bei Kapazitätsüberschreitung wird `BUSY` gemeldet.

## Status — Port 8767

Mindestrolle L1. Initialer Snapshot enthält `you`, `clients` und `devices`. Änderungen werden als `client.online`, `client.offline` und `status` übertragen. Client kann `status` oder `heartbeat` anfordern.

## RollerGuard

Agent-WebSocket liegt hinter `/rg/ws/agent` (Backend-Port 8000); Authentifizierung erfolgt bei aktivierter Authentifizierung mit JWT im Query-Parameter. Query-Token nur über TLS verwenden und nicht protokollieren.
