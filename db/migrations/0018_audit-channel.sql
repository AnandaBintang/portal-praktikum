-- Kanal asal Validasi (web, email, telegram) pada log audit; NULL untuk aksi lain.
ALTER TABLE grade_audit_log ADD COLUMN channel VARCHAR(16) NULL AFTER action;
