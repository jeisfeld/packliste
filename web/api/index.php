<?php
declare(strict_types=1);

ini_set('display_errors', '0');

require __DIR__ . '/../lib/database.php';
require __DIR__ . '/../lib/accounts.php';
require __DIR__ . '/../lib/http.php';
require __DIR__ . '/../lib/auth.php';

try {
    $config = configuration();
    startWeb($config);
    $db = connect($config);
    $method = $_SERVER['REQUEST_METHOD'];
    if ($method === 'GET') {
        $user = currentUser($db);
        $response = ['csrf' => $_SESSION['csrf'], 'user' => $user === null ? null : [
            'username' => $user['username'], 'role' => $user['role'],
        ]];
        $response['offlineAccess'] = $user !== null && isset($_SESSION['selector']);
        $response['setupAvailable'] = $user === null && setupAvailable($db);
        if (($user['role'] ?? '') === 'admin') {
            $response['accounts'] = $db->query('SELECT username, role, active FROM users ORDER BY username')->fetchAll();
        }
        jsonResponse($response);
    }

    if ($method !== 'POST') {
        header('Allow: GET, POST');
        throw new RequestError('Nicht unterstützte HTTP-Methode.', 405);
    }
    if (!hash_equals($_SESSION['csrf'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) {
        throw new RequestError('Die Seite ist abgelaufen. Bitte lade sie neu.', 403);
    }
    $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    if ($type !== 'application/json') {
        throw new RequestError('Erwartet wird application/json.', 415);
    }
    $body = file_get_contents('php://input', false, null, 0, 8193);
    if ($body === false || strlen($body) > 8192) {
        throw new RequestError('Die Anfrage ist zu groß.', 413);
    }
    $data = json_decode($body, true, 8);
    if (!is_array($data)) {
        throw new RequestError('Ungültige JSON-Anfrage.', 400);
    }
    $user = currentUser($db);
    $action = $data['action'] ?? null;
    if ($action === 'setup-admin') {
        redeemAdminCode($db, $data);
        jsonResponse(['ok' => true], 201);
    }
    if ($action === 'login') {
        if ($user !== null) {
            throw new RequestError('Du bist bereits angemeldet.', 409);
        }
        logIn($db, $data);
        jsonResponse(['ok' => true]);
    }
    if ($action === 'logout') {
        logOut($db, $user);
        jsonResponse(['ok' => true]);
    }
    if ($user === null) {
        throw new RequestError('Bitte melde dich an.', 401);
    }

    switch ($action) {
        case 'create-account':
            accountMutation($db, $user, 'admin', function () use ($db, $data): void {
                createAccount($db, $data['username'] ?? null, $data['password'] ?? null, 'user');
            });
            break;
        case 'set-active':
            accountMutation($db, $user, 'admin', function () use ($db, $data): void {
                $active = $data['active'] ?? null;
                if (!is_bool($active)) {
                    throw new RequestError('Ungültiger Kontostatus.', 422);
                }
                $target = query($db, "SELECT id, active FROM users WHERE username = ? AND role = 'user' FOR UPDATE",
                    [username($data['username'] ?? null)])->fetch();
                if (!$target) {
                    throw new RequestError('Benutzerkonto nicht gefunden.', 404);
                }
                if ((bool) $target['active'] !== $active) {
                    query($db, 'UPDATE users SET active = ? WHERE id = ?', [(int) $active, $target['id']]);
                    revokeAll($db, (int) $target['id']);
                }
            });
            break;
        case 'change-password':
            accountMutation($db, $user, 'user', function (array $locked) use ($db, $data): void {
                $old = $data['currentPassword'] ?? null;
                if (!acceptablePassword($old) || !password_verify($old, $locked['password_hash'])) {
                    throw new RequestError('Das aktuelle Passwort ist falsch.', 422);
                }
                query($db, 'UPDATE users SET password_hash = ? WHERE id = ?',
                    [newPasswordHash($data['password'] ?? null), $locked['id']]);
                revokeAll($db, (int) $locked['id']);
            });
            logOut($db, $user);
            break;
        default:
            throw new RequestError('Unbekannte Aktion.', 400);
    }
    jsonResponse(['ok' => true]);
} catch (RequestError $error) {
    jsonResponse(['error' => $error->getMessage()], $error->getCode());
} catch (Throwable $error) {
    error_log('Packliste API: ' . get_class($error) . ' (' . $error->getCode() . ')');
    jsonResponse(['error' => 'Packliste ist gerade nicht verfügbar.'], 500);
}
