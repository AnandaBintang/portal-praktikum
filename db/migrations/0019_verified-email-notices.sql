-- Email pengelola yang terverifikasi, permintaan Validasi per pengelola, dan antrean berkanal.
ALTER TABLE users
  ADD COLUMN verified_email VARCHAR(255) NULL,
  ADD COLUMN notify_email TINYINT(1) NOT NULL DEFAULT 0,
  ADD UNIQUE KEY uq_users_verified_email (verified_email);

-- Kode verifikasi atau token penautan yang sedang berjalan; satu per akun per kanal.
CREATE TABLE IF NOT EXISTS channel_links (
  user_id VARCHAR(64) NOT NULL,
  kind VARCHAR(16) NOT NULL,
  secret_hash CHAR(64) NOT NULL,
  address VARCHAR(255) NULL,
  created_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, kind),
  CONSTRAINT fk_links_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Satu permintaan Validasi per Laporan, pengelola, dan versi Draf Nilai.
CREATE TABLE IF NOT EXISTS validation_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  submission_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  version CHAR(64) NOT NULL,
  file_path VARCHAR(500) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_validation_request (submission_id, user_id, version),
  CONSTRAINT fk_request_submission FOREIGN KEY (submission_id) REFERENCES submissions (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_request_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Antrean lama ditujukan ke webhook yang sudah tidak ada; jangan sampai terkirim lewat Brevo.
UPDATE notifications SET status = 'SKIPPED' WHERE status = 'PENDING';

ALTER TABLE notifications CHANGE COLUMN email address VARCHAR(255) NOT NULL;

ALTER TABLE notifications
  ADD COLUMN channel VARCHAR(16) NOT NULL DEFAULT 'email' AFTER recipient,
  ADD COLUMN validation_request_id BIGINT UNSIGNED NULL;
