# Migrationshinweise auf v1.13.0

- REST-/WebSocket-Verträge werden auf einheitliche `type`-Envelope umgestellt. Clients sollten Fehler als JSON (`type: error`, `code`, `message`) behandeln.
- Produktionsbetrieb benötigt einen zufälligen `SECRET_KEY` mit mindestens 32 Zeichen; keine eingebauten Demo-Zugangsdaten verwenden. Nutzer sollten mit argon2 gehashten Passwörtern angelegt werden.
- RollerGuard-Suche verwendet `device_id` statt `mac` als Request-Feld. Geschützte Endpunkte benötigen Bearer-JWT.
- Android-Buildziel ist API 36 (AGP 8.11.0, Gradle 8.13). Android-`versionCode` wird aus `MAJOR.MINOR.PATCH` als `MAJOR × 1.000.000 + MINOR × 1.000 + PATCH` abgeleitet; `MINOR` und `PATCH` müssen jeweils kleiner als 1000 sein. Vor Play-Veröffentlichungen prüfen, dass der neue Code höher als jede zuvor veröffentlichte Version ist.
- Vor Datenbankschemaänderungen stets Backups der bestehenden SQLite-Datenbanken erstellen.
