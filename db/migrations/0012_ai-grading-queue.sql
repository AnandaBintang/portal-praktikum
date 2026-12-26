-- Antrean penilaian otomatis di latar belakang (hardening-audit#15).
ALTER TABLE submissions
  ADD COLUMN ai_attempts INT NOT NULL DEFAULT 0,
  ADD COLUMN ai_next_at DATETIME(3) NULL,
  ADD INDEX idx_sub_ai_queue (ai_status, ai_next_at);
