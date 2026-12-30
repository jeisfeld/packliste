<?php
declare(strict_types=1);

// Copy this template to db_config.php OUTSIDE the public webroot.
// If STRATO does not allow this, use a protected config directory
// and verify that HTTP access to it is denied.
// Never commit real values or send them to a code assistant.
return [
    'host' => 'DATABASE_HOST',
    'port' => 3306,
    'database' => 'DATABASE_NAME',
    'username' => 'DATABASE_USER',
    'password' => 'DATABASE_PASSWORD',
    'charset' => 'utf8mb4',
];
