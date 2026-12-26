# Portal Praktikum

Portal pengumpulan laporan dan asesmen praktikum. Operasi server (migrasi, backup, arsip): [docs/operasi.md](docs/operasi.md).

## Menjalankan

Butuh Node 24, pnpm, MySQL 8, Go (runner kode), dan Python 3 + `pypdf` (`pip install -r requirements.txt`).

```bash
pnpm install
cp .env.example .env      # isi DB_*
pnpm migrate
pnpm set-passwords        # password awal akun pengelola
pnpm build && pnpm start
```

Untuk pengembangan frontend: `pnpm dev` (port 5230).

## Test

```bash
pnpm typecheck
pnpm test                 # test logika lalu test API
pnpm build
```

Test API membuat ulang database `praktikum_test` di MySQL lokal (`TEST_DB_HOST`, `TEST_DB_PORT`, `TEST_DB_USER`, `TEST_DB_PASSWORD`; bawaan `root` tanpa password pada 127.0.0.1) dan butuh `mysqldump`, `mysql`, serta `tar` di PATH. Jangan arahkan ke server produksi. CI menjalankan urutan yang sama (`.github/workflows/ci.yml`).

## Skrip visual

Memerlukan server yang sedang berjalan dan Chrome/Chromium.

```bash
BASE_URL=http://127.0.0.1:5230 CHROME_PATH=/path/ke/chrome \
A11Y_USER=... A11Y_PASSWORD=... node scripts/test_a11y.mjs
```

`scripts/test_a11y.mjs` memeriksa aksesibilitas dan layout sempit halaman utama. `scripts/test_modul_export.mjs` menguji tombol Export dan dialog peringatannya terhadap server yang berjalan: `BASE_URL=... CHROME_PATH=... UI_USER=... UI_PASSWORD=... node scripts/test_modul_export.mjs`.

Skrip `scripts/*.mjs` lainnya adalah tangkapan layar lama: kredensial lewat `UI_PASSWORD`, browser lewat `CHROME_PATH`, alamat tetap `127.0.0.1:5230`, dan selector-nya belum tentu cocok dengan UI sekarang.
