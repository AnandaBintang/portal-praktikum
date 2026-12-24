-- Akun staf dapat dinonaktifkan (hardening-audit#20).
ALTER TABLE users
  ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1;
