<?php
declare(strict_types=1);

const REMEMBER_SECONDS = 180 * 86400;
const DUMMY_HASH = '$2y$12$9bGyfEH6Suz5rilWXP9tcuw13YTGbqKKvI/SaCKsM69t8Qa3SB9/S';

function startLoginSession(array $user, ?string $selector): void
{
    if (!session_regenerate_id(true)) {
        throw new RuntimeException('Sitzung konnte nicht erneuert werden.');
    }
    $_SESSION = [
        'uid' => (int) $user['id'],
        'version' => (int) $user['auth_version'],
        'opened' => time(),
        'seen' => time(),
        'selector' => $selector,
        'csrf' => bin2hex(random_bytes(32)),
    ];
}

function currentUser(PDO $db): ?array
{
    if (isset($_SESSION['uid'])) {
        if (time() - $_SESSION['seen'] < 1800 && time() - $_SESSION['opened'] < 43200) {
            $user = query($db, "SELECT id, username, role, auth_version FROM users
                WHERE id = ? AND active = 1 AND auth_version = ?
                AND (? IS NULL OR EXISTS (SELECT 1 FROM auth_tokens
                    WHERE selector = ? AND user_id = users.id AND expires_at > UTC_TIMESTAMP()))",
                [$_SESSION['uid'], $_SESSION['version'], $_SESSION['selector'], $_SESSION['selector']])->fetch();
            if ($user) {
                $_SESSION['seen'] = time();
                return $user;
            }
        }
        $_SESSION = ['csrf' => $_SESSION['csrf']];
    }

    $cookie = $_COOKIE[$GLOBALS['remember_cookie']] ?? '';
    if (!preg_match('/\A([0-9a-f]{32})\.([0-9a-f]{64})\z/', $cookie, $parts)) {
        return null;
    }
    [, $selector, $verifier] = $parts;
    $identity = query($db, 'SELECT user_id FROM auth_tokens WHERE selector = ?', [$selector])->fetchColumn();
    if ($identity === false) {
        return null;
    }

    $newVerifier = bin2hex(random_bytes(32));
    $result = transaction($db, function () use ($db, $selector, $verifier, $newVerifier, $identity): ?array {
        // Account before token, also used by password changes and deactivation.
        $user = query($db, 'SELECT id, username, role, auth_version FROM users WHERE id = ? AND active = 1 FOR UPDATE',
            [$identity])->fetch();
        if (!$user) {
            return null;
        }
        $token = query($db, 'SELECT verifier_hash, UNIX_TIMESTAMP(expires_at) AS expiry FROM auth_tokens
            WHERE selector = ? AND user_id = ? AND expires_at > UTC_TIMESTAMP() FOR UPDATE',
            [$selector, $identity])->fetch();
        if (!$token || !hash_equals($token['verifier_hash'], hash('sha256', $verifier, true))) {
            return null;
        }
        query($db, 'UPDATE auth_tokens SET verifier_hash = ? WHERE selector = ?',
            [hash('sha256', $newVerifier, true), $selector]);
        return [$user, (int) $token['expiry']];
    });

    if ($result === null) {
        return null;
    }
    [$user, $expires] = $result;
    startLoginSession($user, $selector);
    rememberCookie("$selector.$newVerifier", $expires);
    return $user;
}

function reserveLoginAttempt(PDO $db, string $name): void
{
    $slot = intdiv(time(), 900);
    if (random_int(1, 32) === 1) {
        query($db, 'DELETE FROM login_limits WHERE time_slot < ? LIMIT 500', [$slot - 1]);
        $db->exec('DELETE FROM auth_tokens WHERE expires_at <= UTC_TIMESTAMP() LIMIT 500');
    }
    $allowed = transaction($db, function () use ($db, $name, $slot): bool {
        $limits = ['ip:' . ($_SERVER['REMOTE_ADDR'] ?? '') => 50, 'user:' . $name => 8];
        foreach ($limits as $key => $limit) {
            $scope = hash('sha256', $key, true);
            query($db, 'INSERT INTO login_limits VALUES (?, ?, 1)
                ON DUPLICATE KEY UPDATE attempts = LEAST(attempts + 1, 100)', [$scope, $slot]);
            if ((int) query($db, 'SELECT attempts FROM login_limits WHERE scope = ? AND time_slot = ?',
                [$scope, $slot])->fetchColumn() > $limit) {
                return false;
            }
        }
        return true;
    });
    if (!$allowed) {
        header('Retry-After: ' . (900 - time() % 900));
        throw new RequestError('Zu viele Anmeldeversuche. Bitte versuche es später erneut.', 429);
    }
}

function logIn(PDO $db, array $data): void
{
    try {
        $name = username($data['username'] ?? null);
    } catch (RequestError) {
        $name = '';
    }
    reserveLoginAttempt($db, $name);
    $password = $data['password'] ?? null;
    $user = query($db, 'SELECT * FROM users WHERE username = ? AND active = 1', [$name])->fetch();
    $verified = password_verify(acceptablePassword($password) ? $password : '', $user['password_hash'] ?? DUMMY_HASH);
    if (!$verified || !$user) {
        throw new RequestError('Benutzername oder Passwort ist ungültig.', 401);
    }

    $remember = ($data['remember'] ?? false) === true;
    $selector = $remember ? bin2hex(random_bytes(16)) : null;
    $verifier = $remember ? bin2hex(random_bytes(32)) : null;
    $expires = time() + REMEMBER_SECONDS;
    transaction($db, function () use ($db, $user, $selector, $verifier, $expires): void {
        $active = query($db, 'SELECT id FROM users WHERE id = ? AND auth_version = ? AND active = 1 FOR UPDATE',
            [$user['id'], $user['auth_version']])->fetchColumn();
        if ($active === false) {
            throw new RequestError('Benutzername oder Passwort ist ungültig.', 401);
        }
        if ($selector !== null) {
            query($db, 'INSERT INTO auth_tokens (selector, user_id, verifier_hash, expires_at) VALUES (?, ?, ?, FROM_UNIXTIME(?))',
                [$selector, $user['id'], hash('sha256', $verifier, true), $expires]);
        }
    });
    startLoginSession($user, $selector);
    if ($selector !== null) {
        rememberCookie("$selector.$verifier", $expires);
    } else {
        rememberCookie('', 1);
    }
}

function logOut(PDO $db, ?array $user): void
{
    if ($user !== null && isset($_SESSION['selector'])) {
        query($db, 'DELETE FROM auth_tokens WHERE user_id = ? AND selector = ?', [$user['id'], $_SESSION['selector']]);
    }
    rememberCookie('', 1);
    setcookie(session_name(), '', ['expires' => 1] + $GLOBALS['cookie_options']);
    $_SESSION = [];
    session_destroy();
}

function accountMutation(PDO $db, array $user, string $role, callable $operation): void
{
    transaction($db, function () use ($db, $user, $role, $operation): void {
        $locked = query($db, 'SELECT * FROM users WHERE id = ? AND active = 1 AND auth_version = ? FOR UPDATE',
            [$user['id'], $user['auth_version']])->fetch();
        if (!$locked) {
            throw new RequestError('Bitte melde dich erneut an.', 401);
        }
        if ($role === 'admin' && $locked['role'] !== 'admin') {
            throw new RequestError('Diese Aktion ist der Benutzerverwaltung vorbehalten.', 403);
        }
        $operation($locked);
    });
}
