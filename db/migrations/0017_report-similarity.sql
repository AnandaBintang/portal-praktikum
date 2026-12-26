-- Indikasi kemiripan antar laporan (hardening-audit#24). Sinyal pasif; tidak menyentuh nilai.
CREATE TABLE IF NOT EXISTS report_fingerprints (
  file_path VARCHAR(191) PRIMARY KEY,
  assignment_id VARCHAR(64) NOT NULL,
  hashes MEDIUMBLOB NOT NULL,
  compared TINYINT(1) NOT NULL DEFAULT 0,
  INDEX idx_fp_queue (compared, assignment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS report_similarity (
  assignment_id VARCHAR(64) NOT NULL,
  file_a VARCHAR(191) NOT NULL,
  file_b VARCHAR(191) NOT NULL,
  score DECIMAL(4,3) NOT NULL,
  PRIMARY KEY (file_a, file_b),
  INDEX idx_sim_asg (assignment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
