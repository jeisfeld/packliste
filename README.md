# Packliste

Selbst gehostete, deutschsprachige Web-App zum persönlichen Verwalten und Wiederverwenden von Packlisten. Meilenstein 1 enthält Anmeldung, Benutzerverwaltung, Datenbankschema und eine responsive Grundoberfläche. Listenbearbeitung, Import und PWA-Installation folgen in eigenen Meilensteinen. Die vorhandenen JSON-Dateien können bis zum Import privat aufbewahrt werden.

- [Projektspezifikation](SPECIFICATION.md)
- [Entwicklungsanweisungen](AGENTS.md)

## Struktur

| Verzeichnis | Inhalt |
| --- | --- |
| `web/` | PHP-Einstiegspunkte, API, Bibliotheken, Styles, JavaScript und bereitgestellte Packliste-Icons |
| `database/` | Nummerierte SQL-Migrationen |
| `bin/` | Einrichtung über die PHP-CLI und lokaler Entwicklungsserver |
| `tests/` | HTTP-Integrationstests |

## Lokale Installation

Die Einrichtung wurde mit PHP 8.4 und MariaDB 11.8 getestet. Benötigt werden PHP mit PDO MySQL, MariaDB sowie Bash und für den Integrationstest Python 3. Abweichende Hosting-Versionen und verfügbare Erweiterungen vor dem Deployment prüfen.

1. Eine leere Entwicklungsdatenbank und eine separate Testdatenbank mit `utf8mb4` anlegen. Für den laufenden Webbetrieb ein eigenes Konto mit `SELECT, INSERT, UPDATE, DELETE` auf der jeweiligen Datenbank einrichten. Für Einrichtung und Migration zusätzlich ein getrenntes Konto mit den erforderlichen Schema-Rechten verwenden. Die Testkonfiguration darf für den Integrationstest beide Aufgaben übernehmen.
2. [db_config.example.php](db_config.example.php) als private `db_config.php` außerhalb des DocumentRoot kopieren, Dateirechte auf den Webbenutzer bzw. das eigene Konto begrenzen und die lokalen DB-Daten eintragen. Der Pfad muss absolut sein. Für den lokalen PHP-Server `base_path` auf `/packliste/` und `local_http` auf `true` setzen. Eine zweite, ebenfalls private Konfiguration mit den Zugangsdaten des Migrationskontos ablegen.
3. Im Repository die Migrationen ausführen und einmalig den ersten Administrator anlegen. Das Passwort beim Prompt eingeben. Verwende mindestens zwölf Zeichen und höchstens 72 UTF-8-Bytes.

   ```bash
   export PACKLISTE_CONFIG=/absoluter/privater/pfad/db_config-migration.php
   php bin/setup.php migrate
   read -rs -p 'Admin-Passwort: ' packliste_admin_password
   printf '\n'
   printf '%s\n' "$packliste_admin_password" | php bin/setup.php admin mein_admin
   unset packliste_admin_password
   ```

   Der Installer protokolliert Version und Prüfsumme jeder angewendeten Migration. Er überspringt unveränderte Migrationen bei Wiederholung. Für spätere Schemaänderungen neue Dateien hinzufügen. MariaDB führt DDL mit impliziten Commits aus. Vor einem Update ein wiederherstellbares Backup erstellen und die Migration mit einer Kopie testen.
4. Zum Webbetrieb auf die Konfiguration mit dem eingeschränkten DB-Konto wechseln und den Entwicklungsserver starten.

   ```bash
   export PACKLISTE_CONFIG=/absoluter/privater/pfad/db_config.php
   bash bin/serve-local.sh
   ```

   Die App läuft dann lokal unter `http://127.0.0.1:8765/packliste/`. Ein optionales Argument für das Skript ändert den Port. In der Cloud-Umgebung zuerst `source /workspace/.packliste-dev/activate` ausführen und MariaDB mit `/workspace/.packliste-dev/start` starten. Die vorhandene Entwicklungskonfiguration liegt unter `/workspace/.packliste-dev/development/db_config.php`, die Konfiguration für das Migrationskonto daneben in `migrate.local.php`.

### Tests

Für jeden Lauf eine frische lokale Testdatenbank verwenden. Der Integrationstest migriert sie selbst, legt synthetische Konten an und lässt die Datenbank zur Diagnose bestehen. Niemals eine produktive oder die lokale Entwicklungsdatenbank in `PACKLISTE_TEST_CONFIG` angeben.

```bash
find web bin -name '*.php' -exec php -l {} \;
php -l db_config.example.php
PACKLISTE_TEST_CONFIG=/absoluter/privater/testpfad/db_config.php python3 tests/auth.py
```

Der Test prüft wiederholte Migration, einmaliges Admin-Setup, Anmeldebegrenzung, CSRF, Benutzerrollen, Sitzungswechsel, Tokenrotation und Widerruf sowie die Routen und Assets unter `/packliste/`. Der zusätzliche Modus `python3 tests/auth.py --shared-hosting` prüft mit einer weiteren leeren Testdatenbank den SQL-Import, den einmaligen Einrichtungscode und die private Konfiguration im kopierten Web-Verzeichnis.

## STRATO-Installation per SQL und Dateiupload

Ziel ist `https://jeisfeld.de/packliste/`. Für diesen Weg genügen die SQL-Oberfläche des Hosters (z. B. phpMyAdmin), ein Dateiupload und der Browser. Voraussetzungen sind HTTPS, PHP mit PDO MySQL, MariaDB und Apache-Zugriffsschutz für das private Verzeichnis.

1. In der **leeren Packliste-Datenbank** [01-schema.sql](database/shared-hosting/01-schema.sql) importieren. Die Datei enthält das Schema und die Einträge für die Migrationshistorie.
2. Den Inhalt von `web/`, einschließlich der versteckten `.htaccess`-Dateien, in das Serververzeichnis `packliste/` kopieren. Die `db_config.php` zunächst zurückhalten. Den HTTP-Zugriff auf `https://jeisfeld.de/packliste/private/access-check.txt` prüfen. Nur wenn der Server den Zugriff mit HTTP 403 oder 404 abweist, die Konfiguration in dieses Verzeichnis hochladen. Bei HTTP 200 zuerst den Zugriffsschutz korrigieren.
3. Die private `db_config.php` anhand der [Vorlage](db_config.example.php) konfigurieren, insbesondere mit `base_path` gleich `/packliste/` und `local_http` gleich `false`. Ohne `PACKLISTE_CONFIG` liest die App `private/db_config.php` relativ zu ihrem Installationsverzeichnis. Wenn eine Datei außerhalb des DocumentRoot möglich ist, kann wie bisher `PACKLISTE_CONFIG` auf deren absoluten Pfad gesetzt werden. Der explizite Pfad hat Vorrang. Wenn der Tarif getrennte DB-Konten zulässt, dem Laufzeitkonto nur `SELECT, INSERT, UPDATE, DELETE` auf dieser Datenbank geben.
4. Mit einem Passwortgenerator einen zufälligen Code aus **24 Buchstaben und Ziffern** erzeugen. In [02-admin-code.sql](database/shared-hosting/02-admin-code.sql) den Platzhalter `HIER_CODE_EINTRAGEN` durch den eigenen Code ersetzen, die einfachen Anführungszeichen stehen lassen und das einzelne SQL-Statement ausführen. Die App über HTTPS öffnen und im Formular **Administratorkonto einrichten** genau denselben Code eingeben. Groß- und Kleinschreibung beachten. Der Code gilt 24 Stunden und wird beim Anlegen des Kontos verbraucht. Solange noch kein Konto existiert, ersetzt ein weiterer Lauf mit einem neu erzeugten Code den bisherigen.
5. Über HTTPS Anmeldung, Styles und Favicon unter `/packliste/` prüfen. SQL-Dateien, Tests, CLI-Werkzeuge und das Git-Verzeichnis bleiben außerhalb des Uploads.

Hat die Datenbank bereits ein Schema mit Migrationshistorie, zuerst ein Backup erstellen und nur die fehlenden Migrationen einspielen. Bei einer Installation des vorherigen Meilensteins kann die idempotente `01-schema.sql` die fehlende Tabelle für das Admin-Setup und deren Historieneintrag ergänzen. Das vorhandene Administratorkonto bleibt gültig.

Die SQL-Sammlung lässt sich nach neuen Migrationen mit `php bin/build-install-sql.php > database/shared-hosting/01-schema.sql` regenerieren.

### Anmeldung und Kontoverwaltung

Der Administrator legt Benutzer an und kann deren Konten deaktivieren und reaktivieren. Benutzer können ihr eigenes Passwort ändern. Eine Sitzung endet nach 30 Minuten ohne API-Aktivität oder spätestens nach zwölf Stunden. Mit der Option „Auf diesem Gerät angemeldet bleiben“ kann der Browser über ein Geräte-Cookie erneut eine Sitzung aufbauen. Der Server rotiert den Nachweis beim Wiederaufbau. Der Token läuft spätestens 180 Tage nach der Passwortanmeldung ab. Abmelden widerruft den Token dieses Geräts. Passwortänderung und Deaktivierung widerrufen alle Sitzungen und Tokens des betroffenen Kontos.
