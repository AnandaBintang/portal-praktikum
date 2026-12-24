# Operasi: migrasi, backup, restore

## Ekstraksi PDF (penilaian otomatis)

Butuh Python 3 dengan `pypdf`: `pip install -r requirements.txt` (atau pakai venv dan setel `PDF_PYTHON=/path/venv/bin/python`). Tanpa itu server memperingatkan saat start dan setiap laporan ditandai untuk penilaian manual.

## Migrasi skema

Skema berubah lewat berkas di `db/migrations/NNNN_nama.sql`; runner menjalankannya berurutan, tepat satu kali, dan mencatatnya di tabel `schema_migrations`.

```bash
pnpm migrate:status   # versi terpasang, migrasi tertunda (exit 1 bila ada), berkas yang berubah sejak dipasang
pnpm migrate          # terapkan yang tertunda
```

- **Database kosong**: `db/schema.sql` (skema terkini) dibuat dan semua migrasi dicatat sebagai baseline.
- **Database lama tanpa catatan versi**: diadopsi. Perubahan yang sudah berlaku dilewati, yang belum ada diterapkan, lalu semuanya dicatat.
- **Migrasi baru**: tambah `db/migrations/00NN_nama.sql` dan ubah `db/schema.sql` agar sama hasilnya. Jangan edit migrasi yang sudah terpasang (`migrate:status` melaporkannya sebagai BERUBAH).
- Server menulis peringatan saat start bila ada migrasi tertunda. Migrasi tidak berjalan otomatis.
- DDL MySQL tidak transaksional: migrasi yang gagal di tengah berkas tidak dicatat dan perlu dirapikan manual sebelum diulang.

## User database dengan hak minimum

Aplikasi cukup `SELECT, INSERT, UPDATE, DELETE`. Migrasi dan backup memakai `DB_ADMIN_USER` bila diisi.

```sql
CREATE USER 'praktikum_app'@'127.0.0.1' IDENTIFIED BY '<sandi-kuat>';
GRANT SELECT, INSERT, UPDATE, DELETE ON praktikum.* TO 'praktikum_app'@'127.0.0.1';

CREATE USER 'praktikum_admin'@'127.0.0.1' IDENTIFIED BY '<sandi-lain>';
GRANT ALL PRIVILEGES ON praktikum.* TO 'praktikum_admin'@'127.0.0.1';
```

## Backup

```bash
pnpm backup
```

Menghasilkan `backups/portal-<UTC>/` berisi `db.sql.gz` (mysqldump konsisten, `--single-transaction`), `uploads.tar.gz`, dan `manifest.json`. Hanya `BACKUP_KEEP` (bawaan 14) backup terbaru yang disimpan; backup gagal tidak meninggalkan folder. Perlu `mysqldump` dan `tar` di PATH.

Jadwal harian (cron, 02:00), dengan log:

```cron
0 2 * * * cd /opt/portal-praktikum && /usr/bin/env pnpm backup >> /var/log/portal-backup.log 2>&1
```

Salin folder `backups/` ke penyimpanan lain (mesin berbeda) secara berkala; backup di disk yang sama tidak melindungi dari kegagalan disk.

## Arsip semester

Admin mengunduhnya lewat **Pengaturan → Unduh Arsip Semester**: satu `.tar` berisi dump database dan folder unggahan. Server memakai `DB_*` dan perlu `mysqldump` serta `tar` di PATH. Arsip memuat hash password dan data mahasiswa: simpan terbatas. Pulihkan ke instalasi kosong dengan `pnpm restore arsip-….tar`.

## Restore

```bash
# Uji ke database dan folder terpisah dulu:
pnpm restore backups/portal-20261220-020000-000 --db praktikum_pulih --uploads /tmp/uploads-pulih
# Pemulihan sebenarnya ke DB_NAME dan uploads/ (harus kosong; --force menimpa):
pnpm restore backups/portal-20261220-020000-000
pnpm migrate:status
```

Restore menolak tujuan yang sudah berisi data kecuali `--force`. Pemulihan diuji otomatis pada database kosong (lihat test backup di `test/api.js`). Perlu `mysql` dan `tar` di PATH.
