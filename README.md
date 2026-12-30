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

Der Test prüft wiederholte Migration, einmaliges Admin-Setup, Anmeldebegrenzung, CSRF, Benutzerrollen, Sitzungswechsel, Tokenrotation und Widerruf sowie die Routen und Assets unter `/packliste/`.

## STRATO-Installation vorbereiten

Ziel ist `https://jeisfeld.de/packliste/`. Vor dem ersten Deployment im konkreten Tarif PHP-CLI/SSH, PDO MySQL, die MariaDB-Version, absolute private Pfade, PHP-Sitzungsspeicher sowie PHP-Ausführung der tatsächlich verwendeten Webserver-Konfiguration prüfen.

1. Eine eigene MariaDB-Datenbank bereitstellen. Falls der Tarif getrennte Konten zulässt, die im lokalen Ablauf beschriebene Trennung und die eingeschränkten Laufzeitrechte übernehmen. Die private `db_config.php` mit `base_path` gleich `/packliste/` und `local_http` gleich `false` außerhalb des DocumentRoot speichern.
2. Migrationen und einmaliges Admin-Setup per PHP-CLI wie oben ausführen. Dafür das Repository oder die benötigten Skripte und Migrationen in einem privaten Verzeichnis bereithalten. Falls im Tarif keine PHP-CLI verfügbar ist, vor dem Deployment einen separaten Administrationsweg für Migration und Einrichtung klären.
3. Ausschließlich den **Inhalt von `web/`** in das Web-Zielverzeichnis `packliste/` kopieren. Es muss `packliste/index.php` entstehen. Das mitgelieferte `.htaccess` setzt den Verzeichnisindex und deaktiviert Verzeichnisauflistungen. `lib/.htaccess` sperrt direkte HTTP-Zugriffe auf Bibliotheken. Im Tarif die Unterstützung dieser Direktiven prüfen.
4. Dem PHP-Webprozess `PACKLISTE_CONFIG` mit dem absoluten privaten Pfad bereitstellen. Bei unterstütztem Apache-`SetEnv` kann dafür serverlokal in `packliste/.htaccess` beispielsweise `SetEnv PACKLISTE_CONFIG /absoluter/privater/pfad/db_config.php` ergänzt werden. Prüfen, ob PHP den Wert erhält und die Datei lesen darf. Die Zugangsdaten selbst gehören nur in die private Datei.
5. In einer getrennten Staging-Installation mit HTTPS prüfen, dass Login und relative Assets unter dem Unterverzeichnis funktionieren, unverschlüsseltes HTTP abgewiesen oder vom Webserver auf HTTPS umgeleitet wird und Sitzungs- und Geräte-Cookies `Secure`, `HttpOnly`, `SameSite=Lax` und den App-Pfad tragen. Private Konfiguration, SQL-Dateien, Bibliotheken und Tests müssen von außen unzugänglich sein. Die übrigen Seiten derselben Domain müssen vertrauenswürdig sein. Eine URL unter derselben Domain teilt ihren Origin mit der App.

### Anmeldung und Kontoverwaltung

Der Administrator legt Benutzer an und kann deren Konten deaktivieren und reaktivieren. Benutzer können ihr eigenes Passwort ändern. Eine Sitzung endet nach 30 Minuten ohne API-Aktivität oder spätestens nach zwölf Stunden. Mit der Option „Auf diesem Gerät angemeldet bleiben“ kann der Browser über ein Geräte-Cookie erneut eine Sitzung aufbauen. Der Server rotiert den Nachweis beim Wiederaufbau. Der Token läuft spätestens 180 Tage nach der Passwortanmeldung ab. Abmelden widerruft den Token dieses Geräts. Passwortänderung und Deaktivierung widerrufen alle Sitzungen und Tokens des betroffenen Kontos.
