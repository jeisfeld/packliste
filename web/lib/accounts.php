<?php
declare(strict_types=1);

final class RequestError extends RuntimeException {}

function username(mixed $value): string
{
    if (!is_string($value) || !preg_match('/\A[a-zA-Z0-9][a-zA-Z0-9_.-]{2,31}\z/', $value)) {
        throw new RequestError('Benutzernamen müssen 3 bis 32 Zeichen lang sein. Erlaubt sind Buchstaben (A–Z), Ziffern, Punkt, Unterstrich und Bindestrich.', 422);
    }
    return strtolower($value);
}

function acceptablePassword(mixed $value): bool
{
    return is_string($value) && strlen($value) <= 72 && !str_contains($value, "\0");
}

function newPasswordHash(mixed $value): string
{
    if (!acceptablePassword($value) || preg_match_all('/./us', $value) < 12) {
        throw new RequestError('Das Passwort braucht mindestens 12 Zeichen und darf höchstens 72 UTF-8-Bytes umfassen.', 422);
    }
    return password_hash($value, PASSWORD_BCRYPT, ['cost' => 12]);
}

function createAccount(PDO $db, mixed $name, mixed $password, string $role): void
{
    try {
        query($db, 'INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)',
            [username($name), newPasswordHash($password), $role]);
    } catch (PDOException $error) {
        if (($error->errorInfo[1] ?? null) === 1062) {
            throw new RequestError('Dieser Benutzername ist bereits vergeben.', 409);
        }
        throw $error;
    }
}

function revokeAll(PDO $db, int $userId): void
{
    query($db, 'UPDATE users SET auth_version = auth_version + 1 WHERE id = ?', [$userId]);
    query($db, 'DELETE FROM auth_tokens WHERE user_id = ?', [$userId]);
}


function firstAdminLock(PDO $db, callable $operation): mixed
{
    $lock = 'packliste:' . hash('sha1', $db->query('SELECT DATABASE()')->fetchColumn());
    if ((int) query($db, 'SELECT GET_LOCK(?, 10)', [$lock])->fetchColumn() !== 1) {
        throw new RequestError('Einrichtung läuft bereits.', 409);
    }
    try {
        return $operation();
    } finally {
        query($db, 'SELECT RELEASE_LOCK(?)', [$lock]);
    }
}

function hasAccounts(PDO $db): bool
{
    return $db->query('SELECT 1 FROM users LIMIT 1')->fetchColumn() !== false;
}

function setupAvailable(PDO $db): bool
{
    return !hasAccounts($db) && $db->query('SELECT 1 FROM admin_setup
        WHERE id = 1 AND expires_at > UTC_TIMESTAMP()')->fetchColumn() !== false;
}

function redeemAdminCode(PDO $db, array $data): void
{
    $code = $data['code'] ?? null;
    if (!is_string($code) || !preg_match('/\A(?:[A-Za-z0-9]{24}|[0-9a-f]{64})\z/', $code)) {
        throw new RequestError('Der Einrichtungscode ist ungültig oder abgelaufen.', 403);
    }
    firstAdminLock($db, function () use ($db, $data, $code): void {
        if (hasAccounts($db)) {
            throw new RequestError('Die Ersteinrichtung ist bereits abgeschlossen.', 409);
        }
        transaction($db, function () use ($db, $data, $code): void {
            $hash = $db->query('SELECT code_hash FROM admin_setup
                WHERE id = 1 AND expires_at > UTC_TIMESTAMP() FOR UPDATE')->fetchColumn();
            if ($hash === false || !hash_equals($hash, hash('sha256', $code, true))) {
                throw new RequestError('Der Einrichtungscode ist ungültig oder abgelaufen.', 403);
            }
            createAccount($db, $data['username'] ?? null, $data['password'] ?? null, 'admin');
            $db->exec('DELETE FROM admin_setup WHERE id = 1');
        });
    });
}
