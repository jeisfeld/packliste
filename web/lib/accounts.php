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
