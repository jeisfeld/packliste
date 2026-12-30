# Packliste

Selbst gehostete, deutschsprachige Web-App zum persönlichen Verwalten und Wiederverwenden frei definierbarer Packlisten. Geplant als installierbare PWA für Android und moderne Windows-Browser, ohne verpflichtende Abonnements oder externe Cloud-Dienste.

## Projektstatus

Initiale Anforderungsdokumentation; die Anwendung ist noch nicht implementiert.

- [Projektspezifikation](SPECIFICATION.md) – Funktionen, Datenmodell, Importformat, Hosting und Meilensteine.
- [Entwicklungsanweisungen](AGENTS.md) – Leitlinien und Prüfungen für Codex und weitere Mitwirkende.

## Zielumgebung

STRATO-Shared-Webhosting mit PHP und MariaDB, über HTTPS in einem Unterverzeichnis (z. B. `/packliste/`). Die konkreten Versionen und verfügbaren Hosting-Funktionen sind vor dem Deployment zu prüfen. Entwicklung und Tests erfolgen mit einer separaten Datenbank.

Keine Zugangsdaten, echten Packlisten oder privaten Backups in Git einchecken. Noch keine Installation oder Produktivdatenbank eingerichtet.
