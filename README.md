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

## Projektstruktur

```text
packliste/
├── web/                       # nur dieser Ordner wird deployt
│   ├── index.php              # geplant
│   ├── api/                   # geplante PHP-Endpunkte
│   ├── assets/                # CSS, JavaScript und Icons
│   │   └── icons/
│   │       ├── icon-192.png
│   │       └── icon-512.png
│   ├── favicon.svg
│   ├── favicon.ico
│   ├── manifest.webmanifest   # geplant
│   └── service-worker.js      # geplant
├── database/                  # geplante SQL-Migrationen
├── tests/                     # geplante Tests
├── db_config.example.php
├── README.md
├── SPECIFICATION.md
├── AGENTS.md
└── .gitignore
```

Der **Inhalt** von `web/` wird auf dem Server ins Zielverzeichnis (z. B. `/packliste/`) kopiert; nicht der Ordner `web` selbst. SQL-Migrationen und Tests bleiben außerhalb. Die reale DB-Konfiguration bleibt privat auf dem Server; eine separate native Android-App kann später in einem weiteren Hauptverzeichnis (z. B. `android/`) entstehen.

## Logo und App-Icons

![Packliste](web/favicon.svg)

Das Logo kombiniert einen weißen Koffer mit einem Häkchen auf einem dunkelpetrolfarbenen Grund (`#14675E`). Das SVG ist die skalierbare Quelle und dient zugleich als Favicon. Das ICO enthält 16, 32, 48 und 64 Pixel; die PNG-Versionen in 192 und 512 Pixeln sind für die spätere Einbindung ins PWA-Manifest vorbereitet (purpose: any). Bei Bedarf ein separates maskable Icon ergänzen.

Die App muss Favicon-/Manifest-/Assetpfade relativ zur Installation auflösen, beispielsweise `favicon.svg` statt `/favicon.svg`. Die UI-Farbgestaltung kann sich am Logo orientieren, ist aber noch nicht abschließend festgelegt.
