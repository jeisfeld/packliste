<?php
declare(strict_types=1);

// Kopie als db_config.php außerhalb des DocumentRoot ablegen.
// PACKLISTE_CONFIG muss auf deren absoluten Pfad zeigen.
return [
    'host' => 'DATABASE_HOST',
    'port' => 3306,
    // Optional anstelle von host/port: 'socket' => '/absoluter/pfad/mariadb.sock',
    'database' => 'DATABASE_NAME',
    'username' => 'DATABASE_USER',
    'password' => 'DATABASE_PASSWORD',
    'base_path' => '/packliste/',
    'local_http' => false, // Nur für den internen PHP-Entwicklungsserver auf Loopback.
];
