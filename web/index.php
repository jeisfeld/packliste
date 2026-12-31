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

readfile(__DIR__ . '/app.html');
