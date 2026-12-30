<?php
declare(strict_types=1);

// Router für den PHP-Entwicklungsserver. Verhindert den index.php-Fallback
// für fehlende Dateien und schützt Bibliotheken wie bei der Apache-Installation.
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '');
$web = realpath(__DIR__ . '/../web');
if ($path === '/packliste/') {
    require $web . '/index.php';
    return true;
}
if (str_starts_with($path, '/packliste/') && !str_contains($path, "\0")) {
    $file = realpath($web . '/' . substr($path, strlen('/packliste/')));
    if ($file !== false && is_file($file) && str_starts_with($file, $web . '/')) {
        $relative = substr($file, strlen($web) + 1);
        if (!str_starts_with($relative, 'lib/') && !str_starts_with($relative, 'private/') && !preg_match('~(?:^|/)\.~', $relative)) {
            return false;
        }
    }
}
http_response_code(404);
echo 'Nicht gefunden.';
return true;
