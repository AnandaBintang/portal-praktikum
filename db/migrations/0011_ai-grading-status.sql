-- Status penilaian otomatis per submission (hardening-audit#14).
ALTER TABLE submissions
  ADD COLUMN ai_status VARCHAR(16) NULL,
  ADD COLUMN ai_error VARCHAR(500) NULL;
