# 14: Penilaian AI yang jujur dan fail-closed

**What to build:** Jika layanan AI gagal atau keluarannya terpotong, skor draf dibiarkan kosong dengan status 'belum dinilai otomatis' dan alasan yang terlihat di dashboard, disertai tombol coba ulang; fallback skor berdasarkan panjang teks dihapus. Teks laporan dipisahkan dari instruksi penilaian dalam prompt, dan kegagalan ekstraksi PDF menandai submission untuk penilaian manual. Ketergantungan ekstraksi PDF dibuat eksplisit dan diperiksa saat start.

**Blocked by:** 11

**Status:** ready-for-agent

- [ ] Dengan AI palsu yang gagal, submission tersimpan dengan draf kosong dan status jelas (test API)
- [ ] Laporan berisi teks yang meminta skor 100 tidak mengubah struktur prompt (diverifikasi lewat AI palsu yang merekam prompt)
- [ ] PDF yang tak terbaca ditandai manual, bukan dinilai dari string kosong
- [ ] Startup memberi peringatan jelas bila dependensi ekstraksi PDF tidak tersedia
- [ ] Dashboard menampilkan keadaan 'belum dinilai' dan dapat memicu coba ulang
