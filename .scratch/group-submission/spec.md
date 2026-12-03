# Fitur Pengumpulan Kelompok - Spec

> Aturan dari user (final, hasil klarifikasi):
> - Flag per tugas (`isGroupTask` di assignment). Berlaku untuk tugas apapun, termasuk Week 5 BD.
> - Satu nilai untuk semua anggota (upload sekali, nilai sama semua).
> - Anggota bebas, minimal 2 orang total (ketua/perwakilan + min 1 anggota).
> - Satu perwakilan upload, anggota lain tidak perlu upload.
> - Anggota harus satu kelas yang sama dengan perwakilan.

## 1. Data Model

### 1a. Assignment: field baru `isGroupTask?: boolean`
- Default falsy (tugas personal). Asprak set via checkbox di AssignmentModal.
- Tersimpan di `data/assignments.json`, kolom MySQL tidak perlu (baca assignment dari JSON? TIDAK:
  assignments dibaca dari JSON via readJson, jadi cukup JSON. Mirror assignments ke MySQL tidak ada
  kolomnya -> tambah kolom `is_group_task TINYINT(1) DEFAULT 0` agar mirror konsisten).

### 1b. Submission: field baru (hanya jika tugas kelompok)
- `groupId`: string (`grp-<timestamp>`). Satu grup = satu groupId.
- `groupMembers`: array `[{ nim, name }]` (snapshot anggota saat upload, untuk display).
- `isGroupLeader`: boolean (true untuk perwakilan pengupload).
- Satu submission record PER ANGGOTA (bukan satu record sharing). Alasan: dashboard monitoring,
  rekap CSV, quiz bonus, dan resubmission semuanya keyed by (assignmentId + studentNim), jadi
  N records membuat seluruh alur lama jalan tanpa rombak.

### 1c. MySQL `submissions`: kolom baru
- `group_id VARCHAR(64) NULL`, `group_members JSON NULL`, `is_group_leader TINYINT(1) DEFAULT 0`.
- Index `idx_sub_group (group_id)`.

## 2. Logic Murni (`server/gradingLogic.js`)

```js
export function validateGroupMembers({ assignmentId, leaderNim, memberNims, students, isGroupTask })
```
- Return `{ ok: true, members: [...] }` atau `{ ok: false, message }`.
- Tolak jika: assignmentId kosong, leaderNim kosong, tugas bukan grup (`isGroupTask` falsy)
  tapi memberNims dikirim -> 400 dari server ("tugas ini bukan tugas kelompok").
- Total = 1 (ketua) + memberNims unik (ketua dikeluarkan dari daftar bila ikut terpilih).
- Tolak jika total < 2 ("kelompok minimal 2 orang").
- Tolak jika ada NIM tidak terdaftar atau kelas != kelas ketua.
- `members` = array NIM final (ketua duluan, lalu anggota urut input).

## 3. Backend (`server.js`)

### 3a. `POST /api/assignments` dan `PUT /api/assignments/:id`
- Terima `isGroupTask` (boolean-ish) dari body, simpan ke assignment. Edit tidak boleh
  mengubah flag jika sudah ada submission? BOLEH (YAGNI, asprak tanggung jawab).

### 3b. `POST /api/submissions`
- Body baru: `groupMemberNims` (JSON string array NIM anggota TAMBAHAN, di luar perwakilan).
- Jika `asg.isGroupTask` dan groupMemberNims ada isinya:
  - Validasi via `validateGroupMembers`. Gagal -> 400 + message.
  - AI grading jalan SEKALI (hemat), hasilnya dipakai semua anggota.
  - groupId: pakai groupId lama jika ketua sudah punya record grup untuk assignment ini
    (resubmit), else `grp-${Date.now()}`.
  - Untuk tiap anggota: buat record baru (atau update record lama jika sudah ada untuk
    assignment itu, jadi resubmit). Semua record: file info sama, draf sama, snippet sama,
    `groupId`, `groupMembers` (snapshot), `isGroupLeader` (ketua true).
  - Hook quiz bonus yang sudah ada jalan per anggota seperti biasa.
- Jika `asg.isGroupTask` tapi groupMemberNims kosong -> 400 ("tugas kelompok wajib
  memilih minimal 1 anggota").
- Jika BUKAN group task tapi groupMemberNims dikirim -> 400.
- Response tambah `groupId`, `memberCount`.

### 3c. `PUT /api/submissions/:id/grade` (propagasi nilai grup)
- Setelah update record target seperti biasa (termasuk re-apply quiz bonus target),
  jika target punya `groupId`: terapkan finalScore/feedback/isValidated/status/gradedBy/
  gradedAt/rubricScores yang SAMA ke semua record dengan groupId + assignmentId sama.
- Lalu re-apply quiz bonus per anggota (rank tiap NIM bisa beda) via findQuizRank +
  withQuizBonusApplied yang sudah ada.
- Response tambah `groupPropagated: <jumlah anggota terdampak>`.
- Jika bukan grup: alur lama unchanged.

### 3d. Rekap CSV, dashboard stats, quiz bonus: TIDAK berubah
- Otomatis benar karena N records per anggota.

## 4. Frontend

### 4a. `AssignmentModal.tsx`
- Checkbox "Tugas Kelompok" (ikon Users). Simpan `isGroupTask` ke POST/PUT.
- `AssignmentItem` tambah `isGroupTask?: boolean`.
- Badge kecil "Kelompok" di daftar tugas dashboard jika aktif.

### 4b. `App.tsx` form mahasiswa
- State baru `selectedGroupNims: string[]`. Reset saat assignment berubah / bukan grup.
- Jika `currentActiveAssignment.isGroupTask`: panel "Anggota Kelompok" berisi daftar
  checkbox mahasiswa sekelas (dari prodiStudents, kelas = selectedClass atau kelas
  perwakilan, tidak termasuk perwakilan sendiri). Tampilkan counter "X anggota (+ ketua)".
- Validasi submit: grup wajib min 1 anggota tambahan. Pesan error jelas.
- `existingSubmission` untuk grup: cek record perwakilan ATAU record anggota yang dipilih
  untuk assignment itu (mencegah anggota yang sudah kumpul personal ketimpa diam-diam ->
  tampilkan resubmit confirm seperti biasa).
- `executeSubmission`: kirim `groupMemberNims` (JSON string).
- Success modal: tampilkan jumlah anggota ("Laporan tercatat untuk N anggota").

### 4c. `AsprakDashboard.tsx`
- Badge di baris tabel jika `sub.groupId`: "Kelompok (N)" (pill biru) + tooltip daftar nama.
- Filter status tambah opsi `GROUP` (tugas kelompok).
- Tombol tugas aktif: tampilkan penanda "Kelompok" jika `activeAssignment.isGroupTask`.

### 4d. `GradingModal.tsx`
- Jika submission punya groupId: panel info daftar anggota (read-only) + catatan
  "Nilai yang disimpan berlaku untuk semua N anggota".

## 5. MySQL artefak yang ikut berubah
- `db/schema.sql`: kolom baru + index.
- `server/mysqlMirror.js`: mirror 3 field baru.
- `scripts/migrate_json_to_mysql.js`: insert 3 field baru.
- `scripts/validate_mysql_migration.js`: compare 3 field baru.

## 6. Yang SENGAJA tidak dikerjakan (YAGNI)
- Hapus anggota dari grup saat resubmit (anggota lama yang tidak ada di daftar baru
  recordnya dibiarkan; asprak hapus manual bila perlu). Known limitation, catat di feedback.
- Nilai beda per anggota, konfirmasi anggota, lintas kelas/prodi.
- Riwayat perubahan membership.

## 7. Verifikasi
- `npm test` hijau (kasus validateGroupMembers baru).
- `npm run build` sukses.
- curl: buat tugas grup, submit grup 3 orang -> 3 records 1 groupId; grade 1 -> 3 records
  sama; regrade -> tetap propagate; quiz rank salah satu anggota -> bonus individual tetap.
- Validasi MySQL ulang PASSED.
- Screenshot desktop+mobile: checkbox tugas, panel anggota, badge tabel, info grading.
- Audit diff: tanpa em-dash/en-dash/emoji, tanpa sebut vendor AI.
- Commit identitas AnandaBintang. Data JSON live JANGAN di-commit.
