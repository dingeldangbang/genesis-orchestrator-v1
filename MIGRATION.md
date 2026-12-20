# Migrationshinweise auf v1.13.0

- REST-/WebSocket-Verträge werden auf einheitliche `type`-Envelope umgestellt. Clients sollten Fehler als JSON (`type: error`, `code`, `message`) behandeln.
- Produktionsbetrieb benötigt einen zufälligen `SECRET_KEY` mit mindestens 32 Zeichen; keine eingebauten Demo-Zugangsdaten verwenden. Nutzer sollten mit argon2 gehashten Passwörtern angelegt werden.
- RollerGuard-Suche verwendet `device_id` statt `mac` als Request-Feld. Geschützte Endpunkte benötigen Bearer-JWT.
- Android-Buildziel ist API 35. Prüfe lokal die installierte Android-SDK- und Gradle/AGP-Kompatibilität.
- Vor Datenbankschemaänderungen stets Backups der bestehenden SQLite-Datenbanken erstellen.
