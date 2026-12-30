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
    firstAdminLock($db, function () use ($db, $command, $argv): void {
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
            if (hasAccounts($db)) {
                throw new RuntimeException('Die Ersteinrichtung ist bereits abgeschlossen.');
            }
            $password = fgets(STDIN, 256);
            transaction($db, function () use ($db, $argv, $password): void {
                createAccount($db, $argv[2], $password === false ? null : rtrim($password, "\r\n"), 'admin');
                $db->exec('DELETE FROM admin_setup WHERE id = 1');
            });
            echo "Administratorkonto angelegt.\n";
        }
    });
} catch (Throwable $error) {
    fwrite(STDERR, ($error instanceof PDOException ? 'Datenbankfehler (SQLSTATE ' . $error->getCode() . ')' : $error->getMessage()) . "\n");
    exit(1);
}
