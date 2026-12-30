CREATE TABLE IF NOT EXISTS login_limits (
    scope BINARY(32) NOT NULL,
    time_slot BIGINT UNSIGNED NOT NULL,
    attempts INT UNSIGNED NOT NULL,
    PRIMARY KEY (scope, time_slot),
    INDEX (time_slot)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
