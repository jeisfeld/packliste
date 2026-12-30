<?php
declare(strict_types=1);

function startWeb(array $config): void
{
    $base = $config['base_path'] ?? '/packliste/';
    if (!is_string($base) || !preg_match('~\A/(?:[A-Za-z0-9_-]+/)*\z~', $base)) {
        throw new RuntimeException('Ungültiger Basispfad.');
    }
    $https = in_array($_SERVER['HTTPS'] ?? '', ['on', '1'], true);
    $local = ($config['local_http'] ?? false) === true && PHP_SAPI === 'cli-server'
        && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true);
    if (!$https && !$local) {
        throw new RequestError('Bitte rufe Packliste über HTTPS auf.', 403);
    }
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
    header("Content-Security-Policy: default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'");

    $GLOBALS['cookie_options'] = ['path' => $base, 'secure' => $https, 'httponly' => true, 'samesite' => 'Lax'];
    $suffix = substr(hash('sha256', $base), 0, 12);
    $GLOBALS['remember_cookie'] = 'packliste_device_' . $suffix;
    session_name('packliste_session_' . $suffix);
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.use_trans_sid', '0');
    session_set_cookie_params($GLOBALS['cookie_options']);
    if (!session_start()) {
        throw new RuntimeException('Sitzung konnte nicht gestartet werden.');
    }
    $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
}

function rememberCookie(string $value, int $expires): void
{
    setcookie($GLOBALS['remember_cookie'], $value, ['expires' => $expires] + $GLOBALS['cookie_options']);
}

function jsonResponse(array $data, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    exit;
}
