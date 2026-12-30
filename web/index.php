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
  <link rel="stylesheet" href="assets/app.css">
  <script src="assets/app.js" defer></script>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="./"><img src="favicon.svg" alt="" width="34" height="34">Packliste</a>
      <button id="logout" class="secondary" type="button" hidden>Abmelden</button>
    </div>
  </header>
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
      <p class="account" id="identity"></p>
      <h1 tabindex="-1">Meine Packlisten</h1>
      <p class="card empty">Hier findest du deine Packlisten, sobald die Listenverwaltung verfügbar ist.</p>
      <details class="card">
        <summary>Passwort ändern</summary>
        <form id="password-form" method="post">
          <label>Aktuelles Passwort<input type="password" name="currentPassword" autocomplete="current-password" required></label>
          <label>Neues Passwort<input type="password" name="password" autocomplete="new-password" minlength="12" required></label>
          <p class="hint">Mindestens 12 Zeichen. Die Änderung meldet dich auf allen Geräten ab.</p>
          <button type="submit">Passwort speichern</button>
          <p class="feedback" aria-live="polite"></p>
        </form>
      </details>
      <section id="admin" class="card" hidden>
        <h2>Benutzerverwaltung</h2>
        <ul id="accounts" aria-label="Benutzerkonten"></ul>
        <form id="create-form" method="post">
          <h3>Benutzer anlegen</h3>
          <label>Benutzername<input name="username" autocomplete="off" autocapitalize="none" minlength="3" maxlength="32" required></label>
          <label>Startpasswort<input name="password" type="password" autocomplete="new-password" minlength="12" required></label>
          <p class="hint">Mindestens 12 Zeichen. Das Startpasswort vertraulich übergeben und nach der ersten Anmeldung ändern lassen.</p>
          <button type="submit">Konto anlegen</button>
          <p class="feedback" aria-live="polite"></p>
        </form>
      </section>
    </div>
  </main>
</body>
</html>
