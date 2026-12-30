-- Replace HIER_CODE_EINTRAGEN with 24 random letters and digits from a password generator.
-- Keep the code private and enter the same code in Packliste.
INSERT INTO admin_setup (id, code_hash, expires_at)
SELECT 1, UNHEX(SHA2(setup.code, 256)), UTC_TIMESTAMP() + INTERVAL 24 HOUR
FROM (SELECT 'HIER_CODE_EINTRAGEN' AS code) AS setup
WHERE CHAR_LENGTH(setup.code) = 24
  AND setup.code NOT REGEXP BINARY '[^A-Za-z0-9]'
  AND NOT EXISTS (SELECT 1 FROM users)
ON DUPLICATE KEY UPDATE code_hash = VALUES(code_hash), expires_at = VALUES(expires_at);
