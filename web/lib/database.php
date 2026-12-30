<?php
declare(strict_types=1);

function configuration(): array
{
    $path = getenv('PACKLISTE_CONFIG') ?: ($_SERVER['PACKLISTE_CONFIG'] ?? '');
    if ($path === '') {
        $fallback = dirname(__DIR__) . '/private/db_config.php';
        if (realpath($fallback) !== $fallback || !is_readable($fallback)) {
            throw new RuntimeException('Private db_config.php fehlt oder ist nicht lesbar.');
        }
        return readConfiguration($fallback);
    }
    $resolved = str_starts_with($path, '/') ? realpath($path) : false;
    if ($resolved === false || !is_readable($resolved)) {
        throw new RuntimeException('PACKLISTE_CONFIG muss auf eine lesbare private PHP-Datei zeigen.');
    }

    $roots = [dirname(__DIR__)];
    if (PHP_SAPI !== 'cli') {
        $documentRoot = realpath(($_SERVER['DOCUMENT_ROOT'] ?? '') ?: '/dev/null/invalid');
        if ($documentRoot === false) {
            throw new RuntimeException('DocumentRoot ist unbekannt.');
        }
        $roots[] = $documentRoot;
    }
    foreach ($roots as $root) {
        if (str_starts_with($resolved, rtrim($root, '/') . '/')) {
            throw new RuntimeException('Die Konfiguration muss außerhalb des Webroots liegen.');
        }
    }

    return readConfiguration($resolved);
}

function readConfiguration(string $path): array
{
    $config = require $path;
    if (!is_array($config)) {
        throw new RuntimeException('Ungültige Konfiguration.');
    }
    return $config;
}

function connect(array $config): PDO
{
    $dsn = isset($config['socket'])
        ? 'mysql:unix_socket=' . $config['socket']
        : sprintf('mysql:host=%s;port=%d', $config['host'], $config['port'] ?? 3306);

    $db = new PDO($dsn . ';dbname=' . $config['database'] . ';charset=utf8mb4',
        $config['username'], $config['password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
    $db->exec("SET time_zone = '+00:00'");
    return $db;
}

function query(PDO $db, string $sql, array $parameters = []): PDOStatement
{
    $statement = $db->prepare($sql);
    $statement->execute($parameters);
    return $statement;
}

function transaction(PDO $db, callable $operation): mixed
{
    $db->beginTransaction();
    try {
        $result = $operation();
        $db->commit();
        return $result;
    } catch (Throwable $error) {
        $db->rollBack();
        throw $error;
    }
}
