<?php
declare(strict_types=1);

require __DIR__ . '/../web/lib/database.php';
require __DIR__ . '/../web/lib/accounts.php';

try {
    $command = $argv[1] ?? '';
    if (!in_array($command, ['migrate', 'admin'], true) || ($command === 'admin' && !isset($argv[2]))) {
        throw new RuntimeException('Aufruf: php bin/setup.php migrate | php bin/setup.php admin BENUTZER (Passwort per stdin)');
    }
    $db = connect(configuration());
    $lock = 'packliste:' . hash('sha1', $db->query('SELECT DATABASE()')->fetchColumn());
    if ((int) query($db, 'SELECT GET_LOCK(?, 10)', [$lock])->fetchColumn() !== 1) {
        throw new RuntimeException('Einrichtung läuft bereits.');
    }
    try {
        if ($command === 'migrate') {
            $db->exec('CREATE TABLE IF NOT EXISTS schema_migrations (
                version VARCHAR(100) PRIMARY KEY,
                checksum CHAR(64) NOT NULL,
                applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
            foreach (glob(__DIR__ . '/../database/*.sql') as $file) {
                $version = basename($file);
                $sql = file_get_contents($file);
                $checksum = hash('sha256', $sql);
                $existing = query($db, 'SELECT checksum FROM schema_migrations WHERE version = ?', [$version])->fetchColumn();
                if ($existing === $checksum) {
                    continue;
                }
                if ($existing !== false) {
                    throw new RuntimeException("Migration wurde nachträglich geändert: $version");
                }
                $db->exec($sql);
                query($db, 'INSERT INTO schema_migrations (version, checksum) VALUES (?, ?)', [$version, $checksum]);
                echo "$version angewendet\n";
            }
        } else {
            if ($db->query('SELECT 1 FROM users LIMIT 1')->fetchColumn() !== false) {
                throw new RuntimeException('Die Ersteinrichtung ist bereits abgeschlossen.');
            }
            $password = fgets(STDIN, 256);
            createAccount($db, $argv[2], $password === false ? null : rtrim($password, "\r\n"), 'admin');
            echo "Administratorkonto angelegt.\n";
        }
    } finally {
        query($db, 'SELECT RELEASE_LOCK(?)', [$lock]);
    }
} catch (Throwable $error) {
    fwrite(STDERR, ($error instanceof PDOException ? 'Datenbankfehler (SQLSTATE ' . $error->getCode() . ')' : $error->getMessage()) . "\n");
    exit(1);
}
