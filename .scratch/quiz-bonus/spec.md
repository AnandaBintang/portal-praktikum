# Fitur Bonus Quizizz Mingguan - Spec

> Aturan dari user (final, hasil klarifikasi):
> - Quiz mingguan onsite via Quizizz, di seluruh kelas (IF + BD).
> - Rank 1 = bebas laprak, boleh kosong tanpa upload, otomatis nilai 100.
> - Rank 2 = +10 dari nilai akhir, mentok 100.
> - Rank 3 = +5 dari nilai akhir, mentok 100.
> - Bonus langsung tervalidasi resmi (isValidated true), bukan draf.
> - Asprak input manual 3 NIM per week per kelas.
> - Scope otomatis week yang sama (quiz week N menempel ke assignment week N di kelas itu).

## 1. Data Model

### 1a. File baru `data/quiz-bonus.json` (array)
```json
[
  {
    "id": "qb-<timestamp>",
    "assignmentId": "week-04",
    "week": 3,
    "studentClass": "IF-50-REG-04",
    "prodi": "informatika",
    "rank1Nim": "108072600030",
    "rank2Nim": "108072600014",
    "rank3Nim": "108072600010",
    "createdBy": "asprak.if",
    "createdAt": "<ISO>",
    "updatedAt": "<ISO>"
  }
]
```
- Unik per (assignmentId + studentClass). Input ulang = update (upsert), bukan duplikat.
- NIM wajib ada di `students.json` dan kelasnya cocok dengan record.

### 1b. Field baru di submission (opsional, hanya jika kena bonus)
- `quizRank`: 1 | 2 | 3
- `quizBonus`: 10 | 5 | 0 (rank 1 = 0 karena langsung 100, bukan bonus poin)
- `quizBonusBy`: username asprak pemberi
- `quizBonusAt`: ISO timestamp

## 2. Logic Murni (`server/gradingLogic.js`)

Fungsi baru:
```js
export function applyQuizBonus(finalScore, rank)
```
- rank 1 -> `{ score: 100, bonus: 0 }`
- rank 2 -> `{ score: min(100, finalScore + 10), bonus: 10 }`
- rank 3 -> `{ score: min(100, finalScore + 5), bonus: 5 }`
- rank lain/null/undefined -> `{ score: finalScore, bonus: 0 }` (no-op, aman dipanggil kapan saja)
- Input non-angka -> diperlakukan sebagai 0 lalu ditambah bonus (rank 2 -> 10, rank 3 -> 5).
- Tidak pernah > 100, tidak pernah < 0. Tanpa minus ASCII aneh, tanpa emoji.

Fungsi validasi:
```js
export function validateQuizBonusInput({ assignmentId, studentClass, rank1Nim, rank2Nim, rank3Nim }, students)
```
- Return `{ ok: true }` atau `{ ok: false, message }`.
- Tolak jika: assignmentId kosong, studentClass kosong, ketiga NIM kosong semua.
- Tolak jika ada NIM duplikat dalam satu record (satu mahasiswa tidak boleh pegang 2 rank).
- Tolak jika NIM tidak ditemukan di students.json ATAU kelas mahasiswa != studentClass.
- Normalisasi: trim NIM, abaikan string kosong (boleh rank dikosongkan, misal quiz hanya ada juara 1-2).

## 3. Backend Endpoints (`server.js`)

### 3a. `GET /api/quiz-bonus?assignmentId=&class=`
- Return `{ success: true, data: [...] }`, filter opsional per assignmentId dan/atau class.
- Read-only, tanpa auth khusus (kutip pola GET /api/submissions yang terbuka).

### 3b. `POST /api/quiz-bonus` (upsert)
- Body: `{ assignmentId, studentClass, rank1Nim, rank2Nim, rank3Nim, asprakName }`.
- Cari assignment, ambil week + prodi dari assignment itu (scope otomatis week sama).
- Validasi via `validateQuizBonusInput`. Gagal -> 400 + message.
- Upsert ke `data/quiz-bonus.json` berdasar (assignmentId + studentClass).
- Efek ke submissions (SEMUA langsung tervalidasi resmi):
  - Rank 1: cari/tidak ada submission pun buat record BARU tanpa file (bebas laprak, boleh kosong). Field: `finalScore: 100, isValidated: true, status: VALIDATED, gradedBy: "<asprak> (Quiz Rank 1 - Bebas Laprak)", gradedAt: now, feedback: catatan bebas laprak, quizRank: 1, quizBonus: 0`. Jika submission sudah ada (sudah upload), tetap dioverride ke 100 tervalidasi. File yang sudah diupload TIDAK dihapus.
  - Rank 2/3: HANYA jika submission sudah ada (sudah upload). Hitung `applyQuizBonus(sub.finalScore ?? sub.draftScore ?? 0, rank)`, set `finalScore`, `isValidated: true, status: VALIDATED`, `gradedBy: "<asprak> (Quiz Rank N +bonus)"`, quizRank/quizBonus/quizBonusBy/quizBonusAt. Jika submission BELUM ada -> lewati (tidak dibuatkan), catat NIM-nya di response `skipped: [...]` agar asprak tahu anaknya belum kumpul.
- Response: `{ success: true, data: record, applied: { rank1, rank2, rank3 }, skipped: [...] }`.
- Seluruh write pakai helper `readJson`/`writeJson` yang sudah ada.

### 3c. Hook yang sudah ada (TANPA endpoint baru, cuma tambah logika)
- `PUT /api/submissions/:id/grade` (regrade manual): setelah asprak set finalScore, cek quiz-bonus record yang cocok (assignmentId + studentClass + NIM). Jika mahasiswa punya rank 2/3 -> re-apply bonus di atas nilai baru (mentok 100), update quizBonusAt. Jika rank 1 -> paksa tetap 100. Ini mencegah regrade manual menghapus bonus secara diam-diam.
- `POST /api/submissions` (mahasiswa upload susulan SETELAH bonus rank 2/3 dicatat): jika record bonus sudah ada untuk NIM itu, re-apply bonus ke submission baru (finalScore = applyQuizBonus(draftBaru)). Jika rank 1 -> tetap 100 tervalidasi. Jika tidak ada record bonus -> alur lama unchanged.
- `GET /api/rekap/csv`: tidak perlu ubah rumus (sudah baca finalScore tervalidasi). Tambah kolom info bonus? TIDAK (YAGNI). Status cell yang sudah ada otomatis ikut karena finalScore sudah benar. Tapi pastikan submission rank-1 tanpa file tetap kehitung (kode rekap cari submission by assignmentId+nim, bukan by file, jadi aman).

## 4. Frontend

### 4a. Komponen baru `src/components/QuizBonusModal.tsx`
- Props: `isOpen, onClose, assignment (aktif di dashboard), selectedClass, students (satu kelas), existingRecord?, onSave(payload)`.
- Isi: 3 field NIM dengan datalist/autocomplete nama kelas itu (reuse pola StudentSelect, tapi sederhana: input + datalist bawaan browser, tanpa dependency baru).
- Menampilkan nama mahasiswa otomatis saat NIM valid (lookup lokal).
- Validasi client ringan: cegah NIM sama di 2 rank, cegah NIM luar kelas. Server tetap validasi ulang.
- Tombol Simpan -> POST /api/quiz-bonus -> onRefresh.

### 4b. `AsprakDashboard.tsx` (tambah, jangan rombak)
- Tombol baru "Bonus Quiz" (ikon Trophy phosphor) di samping Edit/Hapus tugas, di panel tugas aktif. Buka QuizBonusModal untuk (activeAssignment + selectedClass).
- Badge di tiap baris tabel jika `sub.quizRank`: "Quiz #1 Bebas Laprak" / "Quiz #2 +10" / "Quiz #3 +5" (pill amber/gold, di bawah badge validasi).
- Kolom BERKAS PDF: jika submission rank-1 tanpa file -> tampil "-" + label kecil "Bebas Laprak".
- Filter status tambah opsi `QUIZ_BONUS` (hitung penerima bonus di tugas aktif).
- State quizBonus di fetch bareng fetchData di App, teruskan sebagai prop opsional (fallback aman jika undefined).

### 4c. `GradingModal.tsx` (info saja, bukan edit)
- Jika submission punya quizRank: tampilkan banner info "Penerima Quiz Rank N (bonus +X, tervalidasi otomatis)" + tombol Simpan tetap jalan (server re-apply bonus, jadi asprak tidak bisa menghapus bonus diam-diam).
- Jika rank 1: input nilai di-disable (terkunci 100) dengan catatan "Bebas laprak, nilai dikunci 100".

### 4d. `App.tsx` sisi mahasiswa (banner, bukan blokir)
- Jika mahasiswa login/terpilih kena rank 1 di tugas aktif: banner hijau "Selamat! Kamu Rank 1 Quiz week ini - bebas laprak, nilai otomatis 100. Tidak wajib upload." Form upload tetap ada tapi opsional (jangan blokir submit).
- Jika rank 2/3: banner biru "Kamu Rank N Quiz week ini (+X nilai akhir, maks 100). Tetap upload laprak seperti biasa."
- Data bonus di-fetch sekali di fetchData (`/api/quiz-bonus`), simpan di state baru.

## 5. Yang SENGAJA tidak dikerjakan (YAGNI)
- Import CSV/Excel Quizizz (user pilih manual).
- Riwayat/audit log perubahan bonus (cukup updatedAt + quizBonusBy).
- Bonus lintas week / akumulasi multi-week.
- Notifikasi ke mahasiswa (cukup banner saat buka portal).
- Ubah rumus rekap CSV.

## 6. Verifikasi
- `npm test` (runner + kasus bonus baru) hijau.
- `npm run build` (tsc + vite) sukses.
- curl: POST bonus rank1 tanpa submission -> submission tervalidasi 100 tercipta; POST rank2/3 tanpa submission -> skipped; PUT grade ulang tetap re-apply bonus.
- Screenshot desktop+mobile: modal bonus, badge tabel, banner mahasiswa.
- Audit: tanpa em-dash/en-dash/emoji di diff; tanpa sebut vendor AI.
- Commit identitas AnandaBintang.
