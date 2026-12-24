-- Prodi, kelas, dan semester aktif sebagai pengaturan (hardening-audit#22). Nilai awal = perilaku sebelumnya.
CREATE TABLE IF NOT EXISTS app_settings (
  id TINYINT UNSIGNED PRIMARY KEY,
  data JSON NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO app_settings (id, data) VALUES (1, '{"semester":"Ganjil 2026/2027","prodi":{"informatika":{"name":"S1 Informatika","classes":["IF-50-REG-04"]},"bisnis-digital":{"name":"S1 Bisnis Digital","classes":["05-01","05-02","05-05"]}}}');
