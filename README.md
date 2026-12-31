# Packliste

Selbst gehostete, deutschsprachige Web-App zum persönlichen Verwalten und Wiederverwenden von Packlisten. Die Meilensteine 1 bis 3 umfassen Anmeldung, Benutzerverwaltung, Listenbearbeitung, Packmodus sowie Import und Export. Packliste lässt sich als Web-App installieren. Auf einem gemerkten Gerät kannst du bereits geladene Listen offline abhaken.

- [Projektspezifikation](SPECIFICATION.md)
- [Entwicklungsanweisungen](AGENTS.md)

## Listen und Datenaustausch

- **Neue Liste** legt eine Liste an. Im Modus **Bearbeiten** fügst du Gruppen und Artikel hinzu. Beim Bearbeiten eines Artikels kannst du ihn in eine andere Gruppe verschieben. Listen lassen sich am Griff ziehen oder mit den Pfeiltasten der Tastatur verschieben. Gruppen kannst du im Bearbeitungsmodus ziehen oder über die Pfeilschaltflächen verschieben. Artikel sortiert der Server alphabetisch nach deutscher Wörterbuchreihenfolge.
- In jeder Gruppe öffnet **+ Artikel** ein kurzes Formular. Beim Tippen schlägt die App passende Namen aus deinen Listen vor. Das gilt auch beim Anlegen von Gruppen. **⋯** neben einem Artikel oder langes Drücken öffnet seine Aktionen. Dort kannst du ihn bearbeiten, verschieben oder löschen. Über **Artikelaktionen** blendest du die Symbole zum Bearbeiten und Löschen für alle Artikel ein oder aus. Die Menge bleibt optional. Bei Menge eins erscheint keine Zahl.
- Über die Artikelaktionen kannst du einen Artikel innerhalb einer Liste **Verschieben** oder in eine andere eigene Liste **Kopieren**. Im Bearbeitungsmodus kannst du auch eine **Gruppe kopieren**. Kopien behalten Menge und Notiz und beginnen offen.
- Wenn ein Name schon in der Zielliste vorkommt, zeigt die App beim Anlegen oder Kopieren eines einzelnen Artikels die Fundstellen. Beim Anlegen kannst du einen vorhandenen Artikel aus einer anderen Gruppe verschieben oder bewusst einen weiteren anlegen. Unter **Dubletten** siehst du bereits vorhandene Mehrfacheinträge in der aktuellen Liste. Im Hauptmenü zeigt **Dubletten finden** zusätzlich Namen in verschieden benannten Gruppen über alle Listen hinweg. Groß- und Kleinschreibung und äußere Leerzeichen zählen beim Vergleich nicht.
- **Alle Artikel** ist eine automatisch aktualisierte Übersicht deiner Listen. Gleichnamige Gruppen und Artikel werden zusammengefasst. Ein Artikel in zwei verschieden benannten Gruppen erscheint in beiden. Beim Aufklappen eines Artikels siehst du seine Listen mit den jeweiligen Mengen und Notizen. Mit **In Liste** kopierst du ihn direkt aus der Übersicht in eine andere Liste.
- Tippe auf den Gruppennamen, um die Gruppe ein- oder auszuklappen. Der Zähler für offene Artikel bleibt sichtbar.
- **Packen** zeigt den Fortschritt und erlaubt das Abhaken. **Nur offene anzeigen** blendet gepackte Artikel und Gruppen ohne offene Artikel aus. Unter **Hauptmenü → Einstellungen → Abgehakte Artikel ausblenden** kannst du **Sofort** oder eine Wartezeit von einer bis fünf Sekunden wählen. Standardmäßig bleiben abgehakte Artikel fünf Sekunden sichtbar, damit du das Häkchen durch erneutes Tippen entfernen kannst. Die Einstellung gilt auch offline und wird pro Konto im Browser gespeichert. **Häkchen zurücksetzen** öffnet alle Artikel der Liste nach einer Bestätigung. **Duplizieren** erstellt eine unabhängige Kopie mit offenen Artikeln.
- **Importieren** im Hauptmenü nimmt UTF-8-Dateien in JSON v1 oder im unten dokumentierten CSV-Format an. Für die neun vorhandenen Packlisten die privat aufbewahrte JSON-Datei bzw. jede einzelne JSON-Datei auswählen, die Vorschau prüfen und **Importieren** bestätigen. Ein Import legt neue Listen an. Mit **Alle Artikel offen importieren** bleiben sämtliche Artikel der importierten Listen offen. Je Datei sind bis zu 4 MiB möglich.
- Über **Liste exportieren** oder **Alle exportieren** kannst du JSON und CSV herunterladen. Verwende JSON als Backup und denselben Importweg zur Wiederherstellung. Eine Wiederherstellung fügt Listen hinzu und ersetzt vorhandene Listen nicht. Falls eine Sicherung größer als 4 MiB wird, exportiere die Listen einzeln für die spätere Wiederherstellung.

Eine ausgewählte Liste füllt den Arbeitsbereich. Über **☰ → Meine Packlisten** kommst du zur Übersicht zurück. Packliste merkt sich pro Konto und Browser die zuletzt genutzte Ansicht, den Modus **Packen** oder **Bearbeiten**, den Filter **Nur offene** und die sichtbaren **Artikelaktionen**. Offline ist nur der Packmodus verfügbar. Sobald die Verbindung zurückkehrt, gilt wieder der gespeicherte Modus. Ohne gespeicherte Ansicht oder nach dem Löschen der zuletzt geöffneten Liste erscheint die Übersicht.

### Auf Android installieren

Öffne die HTTPS-Adresse der Packliste in Chrome. Tippe im Hauptmenü auf **Installieren** oder auf **⋮ → App installieren** bzw. **Zum Startbildschirm hinzufügen** im Browser und bestätige. Danach lässt sich Packliste über das App-Symbol starten. Das Hauptmenü enthält außerdem **Passwort ändern**, **Abmelden** und für Administratoren **Benutzerverwaltung**. Das Manifest und der Service Worker müssen mit dem restlichen Inhalt von `web/` hochgeladen werden. Die App speichert keine privaten Listen im Service Worker.

### Auf mehreren Geräten packen

Eine geöffnete Liste wird online im sichtbaren Fenster etwa alle zehn Sekunden auf Änderungen geprüft. Mit **Aktualisieren** kannst du sofort nachsehen. Die automatische Prüfung pausiert, solange ein Dialog geöffnet ist. Ausstehende lokale Häkchen bleiben auch beim Abrufen anderer Änderungen erhalten.

### Offline packen

Melde dich mit **Auf diesem Gerät angemeldet bleiben** an und öffne online die Liste, die du unterwegs brauchst. Beim ersten Onlinebesuch lädt die App auch die Dateien für den Offline-Start. Danach kannst du diese Liste ohne Verbindung öffnen und Häkchen setzen oder entfernen. Die Übersicht zeigt offline die auf diesem Gerät gespeicherten Listen. Andere Bearbeitungen, Import und Export sind online verfügbar.

Die App speichert ausstehende Häkchen in diesem Browser, auch wenn sie geschlossen wird. Sie synchronisiert beim nächsten Online-Start oder wenn die Verbindung bei geöffneter App zurückkommt. Der Hinweis auf ausstehende Änderungen bleibt sichtbar, bis der Server sie bestätigt. Beim Synchronisieren gilt pro Artikel der zuletzt übermittelte Haken. Änderungen für inzwischen gelöschte Artikel oder Listen werden gemeldet.

Offline-Daten liegen auf dem Gerät. Verwende die Option zum Angemeldetbleiben auf einem vertrauenswürdigen Gerät. **Abmelden** löscht die lokalen Listen. Wenn noch Häkchen ausstehen, fragt die App vor dem Verwerfen nach. Abmelden braucht eine Onlineverbindung. Bei einer Anmeldung mit einem anderen Konto werden die lokalen Daten des vorherigen Kontos entfernt. Löschen der Browserdaten entfernt auch nicht synchronisierte Häkchen.

### CSV-Format

UTF-8, Komma als Trennzeichen, doppelte Anführungszeichen für Felder mit Kommas, Anführungszeichen oder Zeilenumbrüchen. Am einfachsten dient ein Export als Vorlage. Listen und Gruppen haben je eine eigene Zeile, damit leere Listen und Gruppen erhalten bleiben. Die Nummerierung beginnt bei 1. Gruppen werden pro Liste neu nummeriert. Die Zeilenfolge legt die Reihenfolge der Listen und Gruppen fest.

```csv
type,list_index,category_index,list,category,name,quantity,packed,note
list,1,,Reise,,,,,
category,1,1,Reise,Kleidung,,,,
item,1,1,Reise,Kleidung,T-Shirt,2,0,
```

Der Packstatus ist `0` für offen und `1` für gepackt. Ein fehlender Packstatus wird in der Vorschau gemeldet und der Artikel offen importiert. CSV-Exporte schützen Text, der in Tabellenprogrammen als Formel ausgewertet werden könnte, mit einem führenden Apostroph. Beim Import eines solchen Exports wird der ursprüngliche Text wiederhergestellt.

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

Der Test prüft wiederholte Migration, einmaliges Admin-Setup, Anmeldebegrenzung, CSRF, Benutzerrollen, Sitzungswechsel, Tokenrotation und Widerruf sowie Listenoperationen, Kontotrennung, Sortierung, Duplizieren, atomaren Import, JSON/CSV-Rundlauf und die Routen und Assets unter `/packliste/`. Der zusätzliche Modus `python3 tests/auth.py --shared-hosting` prüft mit einer weiteren leeren Testdatenbank den SQL-Import, den einmaligen Einrichtungscode und die private Konfiguration im kopierten Web-Verzeichnis.

## STRATO-Installation per SQL und Dateiupload

Ziel ist `https://jeisfeld.de/packliste/`. Für diesen Weg genügen die SQL-Oberfläche des Hosters (z. B. phpMyAdmin), ein Dateiupload und der Browser. Voraussetzungen sind HTTPS, PHP mit PDO MySQL, MariaDB und Apache-Zugriffsschutz für das private Verzeichnis.

1. In der **leeren Packliste-Datenbank** [01-schema.sql](database/shared-hosting/01-schema.sql) importieren. Die Datei enthält das Schema und die Einträge für die Migrationshistorie.
2. Den Inhalt von `web/`, einschließlich der versteckten `.htaccess`-Dateien, in das Serververzeichnis `packliste/` kopieren. Die `db_config.php` zunächst zurückhalten. Den HTTP-Zugriff auf `https://jeisfeld.de/packliste/private/access-check.txt` prüfen. Nur wenn der Server den Zugriff mit HTTP 403 oder 404 abweist, die Konfiguration in dieses Verzeichnis hochladen. Bei HTTP 200 zuerst den Zugriffsschutz korrigieren.
3. Die private `db_config.php` anhand der [Vorlage](db_config.example.php) konfigurieren, insbesondere mit `base_path` gleich `/packliste/` und `local_http` gleich `false`. Ohne `PACKLISTE_CONFIG` liest die App `private/db_config.php` relativ zu ihrem Installationsverzeichnis. Wenn eine Datei außerhalb des DocumentRoot möglich ist, kann wie bisher `PACKLISTE_CONFIG` auf deren absoluten Pfad gesetzt werden. Der explizite Pfad hat Vorrang. Wenn der Tarif getrennte DB-Konten zulässt, dem Laufzeitkonto nur `SELECT, INSERT, UPDATE, DELETE` auf dieser Datenbank geben.
4. Mit einem Passwortgenerator einen zufälligen Code aus **24 Buchstaben und Ziffern** erzeugen. In [02-admin-code.sql](database/shared-hosting/02-admin-code.sql) den Platzhalter `HIER_CODE_EINTRAGEN` durch den eigenen Code ersetzen, die einfachen Anführungszeichen stehen lassen und das einzelne SQL-Statement ausführen. Die App über HTTPS öffnen und im Formular **Administratorkonto einrichten** genau denselben Code eingeben. Groß- und Kleinschreibung beachten. Der Code gilt 24 Stunden und wird beim Anlegen des Kontos verbraucht. Solange noch kein Konto existiert, ersetzt ein weiterer Lauf mit einem neu erzeugten Code den bisherigen.
5. Über HTTPS Anmeldung, Styles und Favicon unter `/packliste/` prüfen. SQL-Dateien, Tests, CLI-Werkzeuge und das Git-Verzeichnis bleiben außerhalb des Uploads.

Hat die Datenbank bereits ein Schema mit Migrationshistorie, zuerst ein Backup erstellen und nur die fehlenden Migrationen einspielen. Bei einer Installation des vorherigen Meilensteins kann die idempotente `01-schema.sql` die fehlende Tabelle für das Admin-Setup und deren Historieneintrag ergänzen. Das vorhandene Administratorkonto bleibt gültig. Für das Update von Meilenstein 1 auf 2 und 3 sind keine neuen SQL-Migrationen nötig. Lade den Inhalt des aktualisierten `web/` hoch und behalte die bestehende private `db_config.php` bei.

Die SQL-Sammlung lässt sich nach neuen Migrationen mit `php bin/build-install-sql.php > database/shared-hosting/01-schema.sql` regenerieren.

### Anmeldung und Kontoverwaltung

Der Administrator legt Benutzer an und kann deren Konten deaktivieren und reaktivieren. Benutzer können ihr eigenes Passwort ändern. Eine Sitzung endet nach 30 Minuten ohne API-Aktivität oder spätestens nach zwölf Stunden. Mit der Option „Auf diesem Gerät angemeldet bleiben“ kann der Browser über ein Geräte-Cookie erneut eine Sitzung aufbauen. Der Server rotiert den Nachweis beim Wiederaufbau. Der Token läuft spätestens 180 Tage nach der Passwortanmeldung ab. Abmelden widerruft den Token dieses Geräts. Passwortänderung und Deaktivierung widerrufen alle Sitzungen und Tokens des betroffenen Kontos.
