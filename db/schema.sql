-- Skema MySQL portal praktikum (database: praktikum)
-- Mirror 1:1 dari data/*.json. JSON tetap jadi sumber baca sampai migrasi divalidasi.

CREATE TABLE IF NOT EXISTS students (
  nim VARCHAR(32) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  class VARCHAR(32) NOT NULL,
  -- Hash scrypt PIN mahasiswa; NULL = belum dibuatkan PIN.
  pin_hash VARCHAR(255) NULL,
  email VARCHAR(255) NULL,
  notify_enabled TINYINT(1) NOT NULL DEFAULT 1,
  INDEX idx_students_class (class)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS assignments (
  id VARCHAR(64) PRIMARY KEY,
  week INT NOT NULL DEFAULT 1,
  title VARCHAR(500) NOT NULL,
  course VARCHAR(255) NOT NULL DEFAULT '',
  prodi VARCHAR(32) NOT NULL DEFAULT 'informatika',
  target_classes JSON NULL,
  description MEDIUMTEXT NULL,
  deadline DATETIME NULL,
  attachment_url VARCHAR(500) NOT NULL DEFAULT '',
  created_at DATETIME NULL,
  is_group_task TINYINT(1) NOT NULL DEFAULT 0,
  INDEX idx_assignments_prodi (prodi)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS submissions (
  id VARCHAR(64) PRIMARY KEY,
  assignment_id VARCHAR(64) NOT NULL,
  student_nim VARCHAR(32) NOT NULL,
  student_name VARCHAR(255) NOT NULL DEFAULT '',
  student_class VARCHAR(32) NOT NULL DEFAULT '',
  prodi VARCHAR(32) NOT NULL DEFAULT 'informatika',
  submitted_at DATETIME NULL,
  file_name VARCHAR(500) NOT NULL DEFAULT '',
  file_path VARCHAR(500) NOT NULL DEFAULT '',
  file_size VARCHAR(32) NOT NULL DEFAULT '',
  is_late TINYINT(1) NOT NULL DEFAULT 0,
  days_late INT NOT NULL DEFAULT 0,
  penalty_points INT NOT NULL DEFAULT 0,
  raw_score DECIMAL(5,1) NULL,
  draft_score DECIMAL(5,1) NULL,
  final_score DECIMAL(5,1) NULL,
  rubric_scores JSON NULL,
  feedback MEDIUMTEXT NULL,
  is_ai_indicated TINYINT(1) NOT NULL DEFAULT 0,
  ai_indicated_reason TEXT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING_REVIEW',
  graded_at DATETIME NULL,
  graded_by VARCHAR(255) NOT NULL DEFAULT '',
  extracted_snippet MEDIUMTEXT NULL,
  is_validated TINYINT(1) NOT NULL DEFAULT 0,
  is_resubmission TINYINT(1) NOT NULL DEFAULT 0,
  resubmitted_at DATETIME NULL,
  previous_submitted_at DATETIME NULL,
  previous_file_name VARCHAR(500) NOT NULL DEFAULT '',
  resubmission_count INT NOT NULL DEFAULT 0,
  quiz_rank TINYINT NULL,
  quiz_bonus INT NULL,
  quiz_bonus_by VARCHAR(255) NULL,
  quiz_bonus_at DATETIME NULL,
  quiz_base_score DECIMAL(5,1) NULL,
  quiz_previous_final_score DECIMAL(5,1) NULL,
  quiz_previous_is_validated TINYINT(1) NULL,
  quiz_previous_status VARCHAR(32) NULL,
  quiz_previous_graded_at DATETIME NULL,
  quiz_previous_graded_by VARCHAR(255) NULL,
  quiz_previous_feedback MEDIUMTEXT NULL,
  late_override_by VARCHAR(255) NULL,
  late_override_at DATETIME NULL,
  late_override_note TEXT NULL,
  regraded_at DATETIME NULL,
  regrade_model VARCHAR(128) NULL,
  regrade_rubric VARCHAR(64) NULL,
  group_id VARCHAR(64) NULL,
  group_members JSON NULL,
  is_group_leader TINYINT(1) NOT NULL DEFAULT 0,
  resubmit_unlocked_by VARCHAR(255) NULL,
  resubmit_unlocked_at DATETIME NULL,
  ai_status VARCHAR(16) NULL,
  ai_error VARCHAR(500) NULL,
  ai_attempts INT NOT NULL DEFAULT 0,
  ai_next_at DATETIME(3) NULL,
  INDEX idx_sub_ai_queue (ai_status, ai_next_at),
  INDEX idx_sub_asg (assignment_id),
  INDEX idx_sub_nim (student_nim),
  INDEX idx_sub_asg_nim (assignment_id, student_nim),
  INDEX idx_sub_class (student_class),
  INDEX idx_sub_group (group_id),
  CONSTRAINT fk_sub_asg FOREIGN KEY (assignment_id)
    REFERENCES assignments (id) ON UPDATE CASCADE,
  CONSTRAINT fk_sub_student FOREIGN KEY (student_nim)
    REFERENCES students (nim) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  username VARCHAR(64) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  name VARCHAR(255) NOT NULL DEFAULT '',
  role VARCHAR(32) NOT NULL DEFAULT 'asprak',
  prodi JSON NULL,
  assigned_classes JSON NULL,
  must_change_password TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  email VARCHAR(255) NULL,
  -- Email yang dibuktikan pemiliknya lewat kode; hanya ke sini pesan validasi dikirim.
  verified_email VARCHAR(255) NULL,
  notify_email TINYINT(1) NOT NULL DEFAULT 0,
  telegram_chat_id VARCHAR(32) NULL,
  notify_telegram TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_users_telegram (telegram_chat_id),
  UNIQUE KEY uq_users_verified_email (verified_email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sesi pengelola. id = SHA-256 (hex) dari token cookie; token asli tidak disimpan.
CREATE TABLE IF NOT EXISTS sessions (
  id CHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  created_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  INDEX idx_sessions_user (user_id),
  INDEX idx_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quiz_bonus (
  id VARCHAR(64) PRIMARY KEY,
  assignment_id VARCHAR(64) NOT NULL,
  week INT NOT NULL DEFAULT 1,
  student_class VARCHAR(32) NOT NULL,
  prodi VARCHAR(32) NOT NULL DEFAULT 'informatika',
  created_by VARCHAR(255) NOT NULL DEFAULT '',
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE KEY uq_quiz_asg_class (assignment_id, student_class),
  CONSTRAINT fk_quiz_asg FOREIGN KEY (assignment_id)
    REFERENCES assignments (id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quiz_bonus_entries (
  id VARCHAR(80) PRIMARY KEY,
  quiz_bonus_id VARCHAR(64) NOT NULL,
  rank_no INT NOT NULL,
  student_nim VARCHAR(32) NOT NULL,
  behavior VARCHAR(16) NOT NULL,
  points TINYINT UNSIGNED NULL,
  UNIQUE KEY uq_quiz_entry_rank (quiz_bonus_id, rank_no),
  UNIQUE KEY uq_quiz_entry_student (quiz_bonus_id, student_nim),
  INDEX idx_quiz_entry_student (student_nim),
  CONSTRAINT fk_quiz_entry_bonus FOREIGN KEY (quiz_bonus_id)
    REFERENCES quiz_bonus (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS onsite_assessments (
  id VARCHAR(64) PRIMARY KEY,
  title VARCHAR(500) NOT NULL,
  instructions MEDIUMTEXT NOT NULL,
  prodi VARCHAR(32) NOT NULL DEFAULT 'informatika',
  target_classes JSON NOT NULL,
  mode VARCHAR(16) NOT NULL DEFAULT 'onsite',
  duration_minutes INT NOT NULL,
  join_code VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
  started_at DATETIME NULL,
  ends_at DATETIME NULL,
  created_by VARCHAR(255) NOT NULL DEFAULT '',
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE KEY uq_onsite_join_code (join_code),
  INDEX idx_onsite_prodi (prodi),
  INDEX idx_onsite_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS onsite_questions (
  id VARCHAR(64) PRIMARY KEY,
  assessment_id VARCHAR(64) NOT NULL,
  position INT NOT NULL,
  prompt MEDIUMTEXT NOT NULL,
  prompt_format VARCHAR(16) NOT NULL DEFAULT 'markdown',
  language VARCHAR(32) NOT NULL DEFAULT 'go',
  starter_code MEDIUMTEXT NOT NULL,
  points DECIMAL(5,1) NOT NULL DEFAULT 10,
  INDEX idx_onsite_question_order (assessment_id, position),
  CONSTRAINT fk_onsite_question_assessment FOREIGN KEY (assessment_id)
    REFERENCES onsite_assessments (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS onsite_attempts (
  id VARCHAR(64) PRIMARY KEY,
  assessment_id VARCHAR(64) NOT NULL,
  student_nim VARCHAR(32) NOT NULL,
  student_name VARCHAR(255) NOT NULL DEFAULT '',
  student_class VARCHAR(32) NOT NULL DEFAULT '',
  prodi VARCHAR(32) NOT NULL DEFAULT 'informatika',
  status VARCHAR(16) NOT NULL DEFAULT 'IN_PROGRESS',
  started_at DATETIME NULL,
  last_saved_at DATETIME NULL,
  submitted_at DATETIME NULL,
  final_score DECIMAL(5,1) NULL,
  validated_at DATETIME NULL,
  validated_by VARCHAR(255) NULL,
  integrity_events JSON NULL,
  token_hash CHAR(64) NULL,
  UNIQUE KEY uq_onsite_attempt_student (assessment_id, student_nim),
  INDEX idx_onsite_attempt_assessment (assessment_id),
  CONSTRAINT fk_onsite_attempt_assessment FOREIGN KEY (assessment_id)
    REFERENCES onsite_assessments (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_onsite_attempt_student FOREIGN KEY (student_nim)
    REFERENCES students (nim) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS onsite_answers (
  id VARCHAR(64) PRIMARY KEY,
  attempt_id VARCHAR(64) NOT NULL,
  question_id VARCHAR(64) NOT NULL,
  code MEDIUMTEXT NOT NULL,
  explanation MEDIUMTEXT NOT NULL,
  expected_input MEDIUMTEXT NULL,
  expected_output MEDIUMTEXT NULL,
  actual_output MEDIUMTEXT NULL,
  output_status VARCHAR(16) NULL,
  auto_grade_note MEDIUMTEXT NULL,
  code_score DECIMAL(5,1) NULL,
  explanation_score DECIMAL(5,1) NULL,
  feedback TEXT NULL,
  updated_at DATETIME NULL,
  UNIQUE KEY uq_onsite_answer_question (attempt_id, question_id),
  INDEX idx_onsite_answer_attempt (attempt_id),
  CONSTRAINT fk_onsite_answer_attempt FOREIGN KEY (attempt_id)
    REFERENCES onsite_attempts (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_onsite_answer_question FOREIGN KEY (question_id)
    REFERENCES onsite_questions (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Log audit perubahan nilai (hardening-audit#21). Tanpa FK: catatan bertahan walau data asalnya dihapus.
CREATE TABLE IF NOT EXISTS grade_audit_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at DATETIME(3) NOT NULL,
  actor VARCHAR(64) NOT NULL,
  actor_name VARCHAR(255) NOT NULL DEFAULT '',
  action VARCHAR(32) NOT NULL,
  channel VARCHAR(16) NULL,
  target_type VARCHAR(16) NOT NULL,
  target_id VARCHAR(64) NOT NULL,
  student_nim VARCHAR(32) NOT NULL,
  old_value JSON NULL,
  new_value JSON NULL,
  INDEX idx_audit_target (target_id),
  INDEX idx_audit_nim (student_nim)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Prodi, kelas, dan semester aktif sebagai pengaturan (hardening-audit#22). Nilai awal = perilaku sebelumnya.
CREATE TABLE IF NOT EXISTS app_settings (
  id TINYINT UNSIGNED PRIMARY KEY,
  data JSON NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO app_settings (id, data) VALUES (1, '{"semester":"Ganjil 2026/2027","prodi":{"informatika":{"name":"S1 Informatika","classes":["IF-50-REG-04"]},"bisnis-digital":{"name":"S1 Bisnis Digital","classes":["05-01","05-02","05-05"]}}}');

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dedupe_key VARCHAR(191) NOT NULL UNIQUE,
  created_at DATETIME(3) NOT NULL,
  event VARCHAR(32) NOT NULL,
  recipient VARCHAR(64) NOT NULL,
  channel VARCHAR(16) NOT NULL DEFAULT 'email',
  address VARCHAR(255) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  attempts INT NOT NULL DEFAULT 0,
  next_at DATETIME(3) NULL,
  sent_at DATETIME(3) NULL,
  error VARCHAR(500) NULL,
  validation_request_id BIGINT UNSIGNED NULL,
  INDEX idx_notif_queue (status, next_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
  telegram_chat_id VARCHAR(32) NULL,
  telegram_message_id BIGINT NULL,
  telegram_prompt_id BIGINT NULL,
  INDEX idx_request_telegram (telegram_chat_id),
  UNIQUE KEY uq_validation_request (submission_id, user_id, version),
  CONSTRAINT fk_request_submission FOREIGN KEY (submission_id) REFERENCES submissions (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_request_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
