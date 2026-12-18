-- Normalisasi bonus quiz: peringkat disimpan di quiz_bonus_entries (top-N, behavior custom).
-- Migrasi dari kolom legacy rank1_nim/rank2_nim/rank3_nim dan/atau entries JSON,
-- lalu hapus kolom legacy. Jalankan sekali pada database existing.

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

-- 1) Migrasi record yang sudah memakai kolom entries JSON (bila ada).
INSERT IGNORE INTO quiz_bonus_entries (id, quiz_bonus_id, rank_no, student_nim, behavior, points)
SELECT CONCAT(q.id, '-r', j.ord), q.id, j.ord, j.nim, j.behavior,
       CASE WHEN j.behavior = 'points' THEN j.points ELSE NULL END
FROM quiz_bonus q
JOIN JSON_TABLE(
  q.entries,
  '$[*]' COLUMNS (
    ord FOR ORDINALITY,
    nim VARCHAR(32) PATH '$.nim',
    behavior VARCHAR(16) PATH '$.behavior',
    points INT PATH '$.points'
  )
) j
WHERE q.entries IS NOT NULL
  AND JSON_LENGTH(q.entries) > 0
  AND j.nim IS NOT NULL
  AND TRIM(j.nim) <> '';

-- 2) Migrasi record legacy: rank 1 = bebas laprak, rank 2 = +10, rank 3 = +5.
INSERT IGNORE INTO quiz_bonus_entries (id, quiz_bonus_id, rank_no, student_nim, behavior, points)
SELECT CONCAT(id, '-r1'), id, 1, TRIM(rank1_nim), 'free_laprak', NULL
FROM quiz_bonus
WHERE rank1_nim IS NOT NULL AND TRIM(rank1_nim) <> '';

INSERT IGNORE INTO quiz_bonus_entries (id, quiz_bonus_id, rank_no, student_nim, behavior, points)
SELECT CONCAT(id, '-r2'), id, 2, TRIM(rank2_nim), 'points', 10
FROM quiz_bonus
WHERE rank2_nim IS NOT NULL AND TRIM(rank2_nim) <> '';

INSERT IGNORE INTO quiz_bonus_entries (id, quiz_bonus_id, rank_no, student_nim, behavior, points)
SELECT CONCAT(id, '-r3'), id, 3, TRIM(rank3_nim), 'points', 5
FROM quiz_bonus
WHERE rank3_nim IS NOT NULL AND TRIM(rank3_nim) <> '';

-- 3) Kolom legacy tidak dipakai lagi.
ALTER TABLE quiz_bonus
  DROP COLUMN entries,
  DROP COLUMN rank1_nim,
  DROP COLUMN rank2_nim,
  DROP COLUMN rank3_nim;
