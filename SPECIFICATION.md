# Projektspezifikation – Packliste

## Ziel und Rahmenbedingungen

Eigenständige, deutschsprachige Anwendung als Ersatz für einen nicht mehr gepflegten Packlisten-Dienst. Fokus auf manuell zusammengestellte, wiederverwendbare Listen statt automatischer Reisevorschläge. Keine Abogebühren, keine externe Pflicht-Cloud. Bestehendes STRATO-Webhosting, PHP und MariaDB; HTTPS auf der vorhandenen Domain, Installation im Unterverzeichnis `/packliste/`. Keine eigene (Sub-)Domain voraussetzen. Windows-Browser und Android (installierbare PWA), gemeinsame serverseitige Datenbasis.

## Version 1 – Anforderungen

### Listen, Gruppen und Artikel
- Beliebig viele Listen pro Benutzer (keine künstliche Obergrenze).
- Anlegen, umbenennen, bearbeiten, löschen, duplizieren; unabhängige Kopie aller Gruppen und Artikel. Kopie standardmäßig vollständig unabgehakt; ursprüngliche Liste bleibt unverändert.
- Gruppen (Kategorien) frei anlegen, umbenennen, löschen und sortieren. Reihenfolge individuell je Liste.
- Listen und Gruppen manuell sortieren (Touch und Maus; zugängliche Alternative zu Drag-and-drop, z. B. Hoch-/Runter-Schaltflächen). Reihenfolge serverseitig speichern.
- Artikel frei hinzufügen, bearbeiten, löschen und zwischen Gruppen verschieben. Pflichtfeld Name; positive ganzzahlige Menge (Standard 1), optionale Notiz.
- Artikel innerhalb ihrer jeweiligen Gruppe automatisch alphabetisch sortieren, deutschsprachig, ohne Beachtung der Groß-/Kleinschreibung, mit deterministischer Reihenfolge bei Gleichstand. Umlaute korrekt behandeln. Keine manuelle Artikelsortierung.
- Jede Liste behält ihre unabhängigen Artikel und Status. Die schreibgeschützte Übersicht „Alle Artikel“ fasst gleichnamige Gruppen und Artikel aus den eigenen Listen zusammen und zeigt die jeweiligen Quellen.
- Beim Anlegen von Artikeln und Gruppen bietet die App Namensvorschläge aus den eigenen Listen an. Die Suche nach Dubletten im Hauptmenü findet gleiche Artikelnamen in unterschiedlich benannten Gruppen innerhalb einer oder mehrerer eigener Listen.
- Artikel und Gruppen lassen sich als unabhängige Kopien in andere eigene Listen übernehmen. Beim Anlegen eines Artikels mit bereits vorhandenem Namen bietet die Anwendung an, den vorhandenen Eintrag aus einer anderen Gruppe zu verschieben oder bewusst einen weiteren Eintrag anzulegen. Bereits vorhandene Dubletten sind pro Liste erkennbar.

### Packmodus
- Artikel mit einem Klick/Tap abhaken oder wieder öffnen.
- Umschaltbarer Filter: alle Artikel oder nur offene. Bei ausgeblendeten Artikeln keine Daten löschen. Gruppen ohne offene Artikel sind im Filter ausgeblendet. In den Einstellungen des Hauptmenüs lässt sich das Ausblenden abgehakter Artikel auf sofort oder nach einer bis fünf Sekunden einstellen. Standard sind fünf Sekunden. Solange der Artikel noch sichtbar ist, lässt sich das Häkchen rückgängig machen. Die Einstellung wird pro Konto im Browser gespeichert und steht auch offline zur Verfügung.
- Fortschritt für die Liste und Anzahl offener Artikel je Gruppe. Gruppen können unabhängig ein- und ausgeklappt werden.
- Alle Häkchen einer Liste zurücksetzen, mit Bestätigung; Artikel, Mengen, Gruppen und Sortierung bleiben erhalten.
- Kompakte mobile und Desktop-Ansicht mit Touch-Zielen, Schnellaktionen zum Hinzufügen und Bearbeiten von Artikeln und ausgeblendeter Standardmenge 1. Die gewählte Liste füllt den Arbeitsbereich. Die Übersicht ist über das Hauptmenü erreichbar. Die zuletzt geöffnete Ansicht, der Modus, der Filter für offene Artikel und die Sichtbarkeit der Artikelaktionen werden pro Konto und Browser gespeichert.

### Benutzer und Anmeldung
- Mehrbenutzerfähigkeit von Beginn an; anfangs ein Administrator.
- Benutzer durch Administrator anlegen/deaktivieren; keine öffentliche Selbstregistrierung in V1.
- Jede Liste gehört einem Benutzer; kein Zugriff anderer Benutzer ohne künftige ausdrückliche Freigabe. Administratorrolle erlaubt Benutzerverwaltung, nicht automatisch Einsicht in fremde Listen.
- Einmaliger Login je Browser/Gerät im normalen Gebrauch: langlebige, serverseitig widerrufbare Remember-me-Tokens (Entwurf: max. 180 Tage, Erneuerung bei Nutzung unter einer definierten Ablaufregel), nicht Passwort oder langlebige Sitzung im Browser speichern. Logout widerruft den Token; Passwortänderung und Deaktivierung widerrufen alle Anmeldungen. Nach Ablauf/Browser-Datenlöschung erneut anmelden.
- Sicherer initialer Admin-Setup ohne Standardpasswort und ohne öffentlich bleibenden Installer. Der erste Administrator wird per PHP-CLI oder mit einem einmaligen, 24 Stunden gültigen SQL-Einrichtungscode im Browser eingerichtet. Der Gerätenachweis rotiert beim Aufbau einer neuen Sitzung. Die Frist von 180 Tagen ab Passwortanmeldung bleibt dabei bestehen.

### Datenaustausch
- JSON-Import und -Export vollständiger Listen und optional aller eigenen Listen, sowie CSV-Import/Export mit Listen- und Gruppenspalten. Import zeigt Vorschau, meldet Fehler, validiert und importiert atomar; keine stillen Datenverluste oder Überschreiben bestehender Listen (standardmäßig neue Listen).
- Die neun vorhandenen Packlisten wurden separat in das dokumentierte JSON-Format konvertiert. Die privaten Dateien bleiben außerhalb des Repositorys und können über die Importvorschau eingelesen werden. Für frühere PDF-Exporte ist kein Parser im laufenden Produkt nötig.
- Reihenfolge der Listen in einem Import und der Gruppen aus dem Import erhalten. Artikel gemäß alphabetischer Regel darstellen, nicht anhand der alten Reihenfolge. Bei Migration den zuverlässig erkennbaren Packstatus übernehmen; wenn er nicht erkennbar ist, offen setzen und darauf hinweisen. Optional alle importierten Häkchen zurücksetzen.
- Backup und Wiederherstellung über versioniertes JSON; keine Anmeldedaten/Token exportieren.

## JSON-Austauschformat (Vorschlag v1)

```json
{
  "schemaVersion": 1,
  "lists": [
    {
      "name": "Beispielliste",
      "categories": [
        {
          "name": "Kleidung",
          "items": [
            {
              "name": "T-Shirt",
              "quantity": 2,
              "packed": false,
              "note": ""
            }
          ]
        }
      ]
    }
  ]
}
```

Array-Reihenfolge definiert die manuelle Listen- und Gruppenreihenfolge. `note` optional (Standard leer); `quantity` positive Ganzzahl, `packed` Boolean. Unicode/UTF-8; Namen nicht stillschweigend korrigieren oder zusammenführen. Import erzeugt neue interne IDs. Schema-Version prüfen und unbekannte Formate verständlich ablehnen. Bei Formatänderungen die v1-Kompatibilität bewahren oder eine nachgewiesene Konvertierung bereitstellen.

## Architektur und Datenmodell

- Verbindliche Repository-Struktur: Top-Level-Verzeichnis `web/` enthält alle auf den Webserver ausgelieferten Anwendungsdateien (PHP, API, Assets, Favicon, Manifest und Service Worker). Nur den Inhalt dieses Verzeichnisses in das Zielverzeichnis `/packliste/` deployen. SQL-Migrationen in `database/`, Tests in `tests/`, Dokumentation und Konfigurationsvorlage im Repository-Root. Eine künftige native Android-App kann separat unter `android/` liegen. Reale `db_config.php` bleibt serverprivat und außerhalb des öffentlich erreichbaren Webroots, sofern möglich.
- Logo: bereitgestellte SVG-/ICO-Favicons in `web/` und PNG-App-Icons in `web/assets/icons/` verwenden; PWA-Manifest entsprechend verknüpfen. Das Logo ist ein weißer Koffer mit Häkchen auf dunkelpetrolfarbenem Grund (`#14675E`). Favicon und Icons auch beim Betrieb im Unterverzeichnis korrekt laden.

- Schlankes PHP-Backend, PDO/MariaDB, klar getrennte JSON-API und HTML/CSS/JavaScript-Frontend. Keine Pflicht zu Node.js, Docker oder dauerhaft laufenden Prozessen auf dem Produktiv-Webhost. Lokale Entwicklungsabhängigkeiten sind möglich.
- Installierbare PWA (Manifest, Icons, HTTPS, Start-URL und Scope relativ zum App-Unterverzeichnis). Service-Worker-Scope auf die Anwendung begrenzen. Der Service Worker speichert nur öffentliche Dateien der App. Offline-Kopien geöffneter Listen und ausstehende Häkchen werden in IndexedDB des gemerkten Kontos verwaltet.
- Alle Pfade einschließlich API, Assets, Redirects, Cookie-Pfad, Manifest und Service Worker unter einem konfigurierbaren Basispfad. Ohne Hardcoding eines Domainnamens; testbar auch in Unterverzeichnis.
- Relationale Tabellen: `users`, `auth_tokens`, `packing_lists`, `categories`, `items`. Fremdschlüssel, eindeutige IDs, Integritätsregeln und Transaktionen. Listen haben owner_id und sort_order; Kategorien list_id und sort_order; Artikel category_id, Name, Menge, Notiz, Zustand. Stabile IDs (z. B. UUIDs), Änderungszeitpunkte und Revisionsinformationen als Vorbereitung für Offline-Sync. Bei späterer Synchronisierung Löschungen und Konflikte ausdrücklich modellieren.
- Versionierte SQL-Migrationen, Datenbank-Schema mit utf8mb4 und separatem DB-Benutzer mit minimal erforderlichen Rechten.
- Sicherheitsanforderungen: serverseitige objektbezogene Zugriffsprüfung bei jeder Anfrage, Prepared Statements, sichere Passwort-Hashes (PHP password_hash/password_verify), Session-ID nach Login erneuern, CSRF-Schutz, Ausgabe-Escaping/XSS-Schutz, Login-Rate-Limit, HTTPS, Secure/HttpOnly/SameSite-Cookies. Remember-me-Token kryptografisch zufällig, serverseitig nur gehasht, begrenzt, rotierend und widerrufbar; keine Tokens in localStorage. Keine Geheimnisse im Git oder öffentlich erreichbaren Verzeichnissen. Unterverzeichnis ist keine vollständige Browser-Origin-Isolation: übrige Seiten derselben Domain müssen vertrauenswürdig sein.
- Produktion: DB-Zugangsdaten als serverlokale Konfiguration außerhalb des Webroots, sofern Hosting es unterstützt; ansonsten explizit abgesicherte Konfiguration und nachgewiesener Zugriffsschutz. Nur öffentliche App-Dateien deployen, nicht .git, Tests, private Konfigurationsdateien, Backups oder SQL-Dumps. Keine echten Daten in Tests. Vor Migration Backups und Rollback planen.
- Synchronisierung über MariaDB. Geöffnete Listen prüfen im sichtbaren Online-Fenster regelmäßig auf Änderungen. Ein manueller Abruf ist ebenfalls möglich. Der Offline-Packmodus synchronisiert Häkchen bei erneuter Verbindung oder beim nächsten Online-Start. Der zuletzt übermittelte Zustand gilt je Artikel. Gelöschte Artikel werden nicht wieder angelegt. Sichtbarer Status für laufende/fehlgeschlagene Speicherungen; keine Erfolgsmeldung bei fehlgeschlagenem Request.

## Meilensteine

1. Grundgerüst: Hosting-kompatible Struktur, Konfiguration, DB-Migration, Anmeldung, erste Admin-Einrichtung, Testumgebung und Anleitung.
2. Kernfunktionen: Listen, Gruppen, Artikel, Sortierung, Packmodus, Duplizieren, Reset, mobile und Desktop-Ansicht.
3. Datenaustausch: JSON v1 und CSV, Vorschau, Validierung, Backup/Restore. Vorhandene private Exporte separat importieren.
4. PWA: Installierbarkeit und Tests unter HTTPS im Unterverzeichnis, Android und Windows.
5. Offline-Packmodus für bereits geladene Listen auf gemerkten Geräten. Gemeinsame Listen und Rollen pro Liste bleiben optional für später.

## Akzeptanzkriterien

- Zwei Testbenutzer haben getrennte Daten; manipulierte IDs geben keinen Zugriff auf fremde Listen, Gruppen oder Artikel.
- Eine Liste mit mehreren Kategorien und Umlauten zeigt die gewünschte manuelle Gruppenfolge und alphabetische Artikel ohne Beachtung der Groß-/Kleinschreibung.
- Manuelle Sortierung bleibt nach Reload und auf anderen Geräten erhalten.
- Abhaken, Filter, Reset und Duplizieren funktionieren ohne Verlust von Artikeln oder Mengen.
- Auf einer zweiten Sitzung unter demselben Benutzer sind gespeicherte Änderungen nach Reload sichtbar.
- JSON-Export/Import erhält Namen, Gruppenreihenfolge, Mengen, Notizen und Packstatus; ungültiger Import schreibt keine Teil-Daten.
- Login bleibt nach Schließen des Browsers unter üblichen Bedingungen erhalten; Logout und Tokenwiderruf funktionieren.
- Test unter einem nicht-leeren Basispfad; keine Requests oder Service-Worker-Kontrolle außerhalb des App-Verzeichnisses aufgrund falscher Pfadkonfiguration.
- Tests und Installationsdokumentation vorhanden, keine secrets im Repository.

## Noch vor Produktivbetrieb zu klären

Tatsächliche PHP-/MariaDB-Versionen, PHP-Erweiterungen (PDO MySQL, ggf. intl/mbstring), Hosting-Dateistruktur und Zugriffsmöglichkeiten (SFTP/SSH, DB-Verwaltung), Schutz privater Konfiguration, initialer Admin-Setup/Passwort-Reset und konkrete Deploy-/Backup-Strategie. Keine produktive DB oder Hosting-Zugänge ohne ausdrückliche Abstimmung verwenden.
