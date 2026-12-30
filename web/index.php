<?php
declare(strict_types=1);

ini_set('display_errors', '0');

require __DIR__ . '/lib/database.php';
require __DIR__ . '/lib/accounts.php';
require __DIR__ . '/lib/http.php';

try {
    startWeb(configuration());
    session_write_close();
} catch (RequestError $error) {
    http_response_code($error->getCode());
    header('Content-Type: text/plain; charset=utf-8');
    exit($error->getMessage());
} catch (Throwable $error) {
    http_response_code(503);
    header('Content-Type: text/plain; charset=utf-8');
    exit('Packliste ist gerade nicht verfügbar.');
}
?>
<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Packliste</title>
  <link rel="icon" href="favicon.ico" sizes="any">
  <link rel="icon" href="favicon.svg" type="image/svg+xml">
  <meta name="theme-color" content="#14675e">
  <link rel="manifest" href="manifest.webmanifest">
  <link rel="stylesheet" href="assets/app.css">
  <script src="assets/install.js" defer></script>
  <script src="assets/packing.js" defer></script>
  <script src="assets/app.js" defer></script>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="./"><img src="favicon.svg" alt="" width="34" height="34">Packliste</a>
      <details id="main-menu" hidden>
        <summary aria-label="Hauptmenü" title="Hauptmenü">☰</summary>
        <div class="main-menu-panel">
          <button type="button" id="open-overview" hidden>Meine Packlisten</button>
          <button type="button" id="import-lists" hidden>Importieren</button>
          <button type="button" id="duplicate-report" hidden>Dubletten finden</button>
          <button type="button" id="open-admin" hidden>Benutzerverwaltung</button>
          <button type="button" id="open-password" hidden>Passwort ändern</button>
          <button type="button" id="install-app" hidden>Installieren</button>
          <button type="button" id="logout" hidden>Abmelden</button>
        </div>
      </details>
    </div>
  </header>
  <dialog id="install-help" aria-labelledby="install-heading">
    <form method="dialog">
      <h2 id="install-heading">Packliste installieren</h2>
      <p>Öffne in Chrome auf Android das Menü ⋮ und wähle <strong>App installieren</strong> oder <strong>Zum Startbildschirm hinzufügen</strong>. Bestätige anschließend die Installation.</p>
      <button type="submit">Schließen</button>
    </form>
  </dialog>
  <main>
    <p id="status" role="status">Packliste wird geladen …</p>
    <noscript><p>Für die Anmeldung muss JavaScript aktiviert sein.</p></noscript>
    <section id="setup" class="card login" hidden>
      <h1 tabindex="-1">Administratorkonto einrichten</h1>
      <form method="post">
        <label>Einrichtungscode<input type="password" name="code" autocomplete="off" required></label>
        <label>Benutzername<input name="username" autocomplete="username" autocapitalize="none" required></label>
        <label>Passwort<input type="password" name="password" autocomplete="new-password" minlength="12" required></label>
        <button type="submit">Administratorkonto anlegen</button>
        <p class="feedback" aria-live="polite"></p>
      </form>
    </section>
    <section id="login" class="card login" hidden>
      <h1 tabindex="-1">Anmelden</h1>
      <form method="post">
        <label>Benutzername<input name="username" autocomplete="username" autocapitalize="none" required></label>
        <label>Passwort<input type="password" name="password" autocomplete="current-password" required></label>
        <label class="checkbox"><input type="checkbox" name="remember" checked> Auf diesem Gerät angemeldet bleiben</label>
        <button type="submit">Anmelden</button>
        <p class="feedback" aria-live="polite"></p>
      </form>
    </section>
    <div id="workspace" hidden>
      <p id="packing-status" role="status" aria-live="polite"></p>
      <section id="packing-overview" class="card" aria-labelledby="overview-heading">
        <p class="account" id="identity"></p>
        <h1 id="overview-heading" tabindex="-1">Meine Packlisten</h1>
        <div class="packing-actions">
          <button type="button" id="new-list">Neue Liste</button>
        </div>
        <button type="button" class="secondary" id="all-items">Alle Artikel</button>
        <p id="no-packing-lists" class="hint" hidden>Erstelle eine Liste oder importiere eine vorhandene Datei über das Hauptmenü.</p>
        <ul id="packing-lists"></ul>
        <details id="export-all" hidden>
          <summary>Alle exportieren</summary>
          <div class="packing-actions">
            <button type="button" class="secondary" data-export="json">JSON</button>
            <button type="button" class="secondary" data-export="csv">CSV</button>
          </div>
        </details>
      </section>
      <section id="packing-list" class="card" aria-labelledby="list-heading" hidden></section>
      <dialog id="item-actions" aria-labelledby="item-actions-heading">
        <h2 id="item-actions-heading"></h2>
        <div class="packing-actions"></div>
        <form method="dialog">
          <button type="submit" class="secondary">Schließen</button>
        </form>
      </dialog>
      <dialog id="packing-editor" aria-labelledby="editor-heading">
        <form method="dialog">
          <h2 id="editor-heading"></h2>
          <div id="editor-fields"></div>
          <div id="editor-conflicts" hidden></div>
          <p class="feedback" aria-live="polite"></p>
          <div class="packing-actions">
            <button type="submit">Speichern</button>
            <button type="button" class="secondary" data-close>Abbrechen</button>
          </div>
        </form>
      </dialog>
      <dialog id="packing-import" aria-labelledby="import-heading">
        <form method="dialog">
          <h2 id="import-heading">Packlisten importieren</h2>
          <label>JSON- oder CSV-Datei<input type="file" id="import-file" accept=".json,.csv" required></label>
          <label class="checkbox"><input type="checkbox" id="import-reset"> Alle Artikel offen importieren</label>
          <p class="hint">Die Listen werden als neue Listen angelegt.</p>
          <div id="import-preview" hidden></div>
          <p class="feedback" aria-live="polite"></p>
          <div class="packing-actions">
            <button type="submit" id="preview-prepare">Vorschau</button>
            <button type="button" id="preview-confirm" hidden>Importieren</button>
            <button type="button" class="secondary" data-close>Abbrechen</button>
          </div>
        </form>
      </dialog>
      <dialog id="password-dialog" aria-labelledby="password-heading">
        <h2 id="password-heading">Passwort ändern</h2>
        <form id="password-form" method="post">
          <label>Aktuelles Passwort<input type="password" name="currentPassword" autocomplete="current-password" required></label>
          <label>Neues Passwort<input type="password" name="password" autocomplete="new-password" minlength="12" required></label>
          <p class="hint">Mindestens 12 Zeichen. Die Änderung meldet dich auf allen Geräten ab.</p>
          <button type="submit">Passwort speichern</button>
          <p class="feedback" aria-live="polite"></p>
        </form>
        <form method="dialog" class="dialog-close"><button type="submit" class="secondary">Schließen</button></form>
      </dialog>
      <dialog id="admin" aria-labelledby="admin-heading">
        <h2 id="admin-heading">Benutzerverwaltung</h2>
        <ul id="accounts" aria-label="Benutzerkonten"></ul>
        <p id="account-status" role="status"></p>
        <form id="create-form" method="post">
          <h3>Benutzer anlegen</h3>
          <label>Benutzername<input name="username" autocomplete="off" autocapitalize="none" minlength="3" maxlength="32" required></label>
          <label>Startpasswort<input name="password" type="password" autocomplete="new-password" minlength="12" required></label>
          <p class="hint">Mindestens 12 Zeichen. Das Startpasswort vertraulich übergeben und nach der ersten Anmeldung ändern lassen.</p>
          <button type="submit">Konto anlegen</button>
          <p class="feedback" aria-live="polite"></p>
        </form>
        <form method="dialog" class="dialog-close"><button type="submit" class="secondary">Schließen</button></form>
      </dialog>
      <dialog id="duplicates-dialog" aria-labelledby="duplicates-heading">
        <h2 id="duplicates-heading">Dubletten finden</h2>
        <p class="hint">Artikel mit demselben Namen in unterschiedlich benannten Gruppen.</p>
        <p id="duplicates-status" role="status"></p>
        <ul id="duplicates-results"></ul>
        <form method="dialog"><button type="submit" class="secondary">Schließen</button></form>
      </dialog>
    </div>
  </main>
</body>
</html>
