-- Log audit perubahan nilai (hardening-audit#21). Tanpa FK: catatan bertahan walau data asalnya dihapus.
CREATE TABLE IF NOT EXISTS grade_audit_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at DATETIME(3) NOT NULL,
  actor VARCHAR(64) NOT NULL,
  actor_name VARCHAR(255) NOT NULL DEFAULT '',
  action VARCHAR(32) NOT NULL,
  target_type VARCHAR(16) NOT NULL,
  target_id VARCHAR(64) NOT NULL,
  student_nim VARCHAR(32) NOT NULL,
  old_value JSON NULL,
  new_value JSON NULL,
  INDEX idx_audit_target (target_id),
  INDEX idx_audit_nim (student_nim)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
