-- Kontak penerima dan antrean notifikasi (hardening-audit#23).
ALTER TABLE students
  ADD COLUMN email VARCHAR(255) NULL,
  ADD COLUMN notify_enabled TINYINT(1) NOT NULL DEFAULT 1;

ALTER TABLE users
  ADD COLUMN email VARCHAR(255) NULL;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dedupe_key VARCHAR(191) NOT NULL UNIQUE,
  created_at DATETIME(3) NOT NULL,
  event VARCHAR(32) NOT NULL,
  recipient VARCHAR(64) NOT NULL,
  email VARCHAR(255) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  attempts INT NOT NULL DEFAULT 0,
  next_at DATETIME(3) NULL,
  sent_at DATETIME(3) NULL,
  error VARCHAR(500) NULL,
  INDEX idx_notif_queue (status, next_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
