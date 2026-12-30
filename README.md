# Packliste

Selbst gehostete, deutschsprachige Web-App zum persönlichen Verwalten und Wiederverwenden frei definierbarer Packlisten. Geplant als installierbare PWA für Android und moderne Windows-Browser, ohne verpflichtende Abonnements oder externe Cloud-Dienste.

## Projektstatus

Initiale Anforderungsdokumentation; die Anwendung ist noch nicht implementiert.

- [Projektspezifikation](SPECIFICATION.md) – Funktionen, Datenmodell, Importformat, Hosting und Meilensteine.
- [Entwicklungsanweisungen](AGENTS.md) – Leitlinien und Prüfungen für Codex und weitere Mitwirkende.

## Zielumgebung

STRATO-Shared-Webhosting mit PHP und MariaDB, über HTTPS in einem Unterverzeichnis (z. B. `/packliste/`). Die konkreten Versionen und verfügbaren Hosting-Funktionen sind vor dem Deployment zu prüfen. Entwicklung und Tests erfolgen mit einer separaten Datenbank.

Keine Zugangsdaten, echten Packlisten oder privaten Backups in Git einchecken. Noch keine Installation oder Produktivdatenbank eingerichtet.

## Datenbank vorbereiten

Eine eigene leere MariaDB-Datenbank beim Hostinganbieter anlegen. Als Vorlage für die private Konfiguration dient [`db_config.example.php`](db_config.example.php). Die echte `db_config.php` ist in `.gitignore` ausgeschlossen und gehört vorzugsweise außerhalb des öffentlich erreichbaren Webroots. Das Backend soll einen konfigurierbaren Dateipfad dafür unterstützen. Keine produktiven Zugangsdaten an Codex übergeben; für Entwicklung und Tests eine eigene Datenbank samt Testzugängen verwenden. SQL-Migration und Einrichtung des ersten Administrators folgen mit der Implementierung.
