# Projektanweisungen für Codex

- Lies `SPECIFICATION.md` vor Architektur- und Implementierungsaufgaben. Bei Konflikten haben explizite neuere Nutzeranforderungen Vorrang. Pflege die Spezifikation und das README bei relevanten Änderungen.
- Ziel: schlanke, selbst gehostete, deutschsprachige Packlisten-PWA auf STRATO-Shared-Webhosting (PHP/MariaDB), produktiv im Unterverzeichnis. Keine Pflicht-Abonnements, externen Dienste oder dauerhaften zusätzlichen Serverprozesse; keine unnötigen Frameworks.
- Erstelle zuerst ein testbares Grundgerüst mit Installationsanleitung und DB-Migrationen. Verifiziere konkrete Hosting-Versionen vor Festlegung der Mindestversionen; verwende zunächst eine separate lokale/test DB. Keine produktive DB oder Deployment ohne Nutzerabstimmung.
- Trenne öffentlich auslieferbare Dateien von privater Konfiguration/SQL/Tests. Keine Zugangsdaten, realen Packlisten, privaten Backups oder personenbezogenen Testdaten committen. Nutze synthetische Fixtures. Das Repository kann öffentlich sein.
- Deutsche UI, UTF-8/utf8mb4, deutsche alphabetische Artikelsortierung (case-insensitive, Umlaute); Listen und Kategorien manuell sortierbar. Mobile-first, responsive und mit Tastatur bedienbar.
- Keine absoluten Domain-/Root-Pfade hardcoden; teste Unterverzeichnisinstallation einschließlich PWA-Scope. Nutze same-origin API, sichere Cookies und CSRF-Schutz, serverseitige Autorisierung auf jeder Ressource, PDO Prepared Statements und Transaktionen. Sichere langlebige Anmeldung mit Widerruf, keine öffentlichen Standardpasswörter.
- Keine irreversible Änderung ohne Rückfrage. Erhalte Datenformat-Kompatibilität; schemaVersion 1 als dokumentiertes JSON-Import-/Exportformat unterstützen. Keine produktiven Daten in Tests/Logs.
- Implementiere in kleinen nachvollziehbaren Schritten mit Tests. Mindestens PHP-Syntaxprüfung, automatisierte Tests der Kern-API, Autorisierung, Import, Sortierung und Duplizierung; UI- und Mobiltests wo möglich. Dokumentiere konkrete Testbefehle nach Einrichtung. Melde nicht ausgeführte Prüfungen sowie Annahmen offen.
- Offline-Nutzung und Listenteilung sind spätere Phasen; bereite stabile IDs und Revisionen vor, aber implementiere keine unnötige Offline-Komplexität in V1.
- Keine GitHub Actions mit Deployment oder Veröffentlichung ohne ausdrückliche Freigabe.
