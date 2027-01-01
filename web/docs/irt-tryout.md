# IRT 2PL dan Try Out

## 1. Ringkasan

| | Reguler · Bobot Soal | Reguler · IRT 2PL | Try Out |
|---|---|---|---|
| Penilaian | Seperti sebelumnya (tidak berubah) | IRT per event-mapel | IRT, otomatis |
| Peserta | Semua jenjang | Semua jenjang | SMA/sederajat |
| Hasil | Per mapel | Per mapel | 7 subtes dan rata-rata |
| Peringkat | `ranking_runs` | `ranking_runs` (urut skor IRT) | `tryout_ranking_runs` |

Event lama otomatis bernilai `REGULER` + `WEIGHTED`. Jenis event dan metode penilaian terkunci setelah event keluar dari Draf atau sudah punya pendaftar.

## 2. Implementasi

Tujuh subtes Try Out adalah tujuh mapel SMA bertanda `subjects.tryout_subtest` (nama diawali `TO ·`, dibuat otomatis). Karena itu bank soal, sesi ujian, dan pembahasan yang ada dipakai ulang.

| Bagian | Lokasi |
|---|---|
| Mesin IRT | `src/lib/irt-2pl.ts` |
| Aturan Try Out | `src/lib/tryout.ts` |
| Kalibrasi dan hasil | `src/server/modules/irt/` |
| Paket dan peringkat Try Out | `src/server/modules/tryout/` |
| Halaman admin | `/admin/tryout` |
| Hasil peserta | `/hasil?event=…` |
| Leaderboard Try Out | `/leaderboard/tryout` (filter kampus, jurusan, nama/sekolah; nomor peringkat tetap peringkat keseluruhan) |

| Subtes | Soal | Menit |
|---|---|---|
| 1. Penalaran Umum | 30 | 30 |
| 2. Pengetahuan dan Pemahaman Umum | 20 | 15 |
| 3. Pemahaman Bacaan dan Menulis | 20 | 25 |
| 4. Pengetahuan Kuantitatif | 20 | 20 |
| 5. Literasi Ilmu Pengetahuan | 20 | 42,5 |
| 6. Literasi Bahasa Inggris | 20 | 20 |
| 7. Penalaran Matematika | 20 | 42,5 |

Aturan pengerjaan:

- Timer tiap subtes dihitung server sejak subtes dibuka.
- Urutan subtes tetap. Subtes yang waktunya habis dikirim otomatis saat subtes berikutnya dibuka (atau oleh proses kirim otomatis yang sudah ada).
- Urutan soal diacak sekali per peserta dan disimpan di `exam_sessions.question_order`, sehingga refresh tidak mengubahnya.
- Soal yang pernah ditampilkan dicatat di `exam_sessions.shown_numbers`.

## 3. Migrasi database

Migrasi: `prisma/migrations/20270102090000_irt_tryout`. Hanya menambah kolom, tabel, dan enum. Satu constraint lama (`ck_payments_addon_subjects`) dibuat ulang agar menerima tagihan akses evaluasi.

```
npm run db:deploy
```

Jalankan sebelum versi aplikasi ini dipakai; `next build` tidak menjalankan migrasi. Cadangkan database lebih dulu.

## 4. Algoritma IRT (`2PL-MMAP-EM-1.0`)

- Model: P(benar | θ) = 1 / (1 + exp(−a(θ − b))).
- Kalibrasi butir: Marginal Maximum Likelihood dengan EM, θ ~ N(0,1), 61 titik kuadratur, prior lemah ln a ~ N(0, 0,5) dan intersep ~ N(0, 2).
- Kemampuan peserta: EAP dari pola respons, beserta galat baku.
- Skor tampil: **500 + 100 × θ**. Tidak dinormalisasi terhadap peserta event. Peringkat memakai nilai tanpa pembulatan.

Syarat kalibrasi dinyatakan layak:

- Minimal 100 responden. Dapat diubah lewat baris `settings` berkunci `irt.min_respondents`, tidak bisa di bawah 30. Belum ada tampilan admin untuk ini.
- Tiap butir butuh minimal 5 jawaban benar dan 5 salah.
- Minimal 80% butir stabil (a antara 0,2 dan 4, |b| ≤ 5, galat baku wajar).
- Estimasi konvergen.

Bila tidak layak, alasannya disimpan dan **tidak ada skor yang ditulis**.

Perlakuan data:

| Kondisi | Saat kalibrasi | Saat penilaian |
|---|---|---|
| Tidak pernah ditampilkan | Data kosong | Salah |
| Ditampilkan, tidak dijawab | Salah | Salah |
| Sesi tanpa satu pun jawaban | Tidak ikut | Skor 0 |
| Soal dianulir | Tidak ikut | Tidak ikut |

## 5. Panduan admin

### Try Out

1. Input soal di bank soal pada mapel `TO · …` (jenjang SMA), lalu setujui. Buka menu **Try Out & IRT** sekali agar ketujuh mapel dibuat.
2. Di tab **Paket soal**, pilih soal tiap subtes dan simpan. Paket boleh disimpan belum lengkap.
3. Buat event: pilih jenis **Try Out** dan paketnya. Jadwal tujuh subtes dibuat otomatis mengikuti tanggal mulai dan selesai event. Paket yang belum lengkap ditolak.
4. Publikasikan event.
5. Setelah event berakhir, di tab **Kalibrasi & peringkat** jalankan **Kalibrasi IRT** untuk ketujuh subtes.
6. Hitung peringkat Try Out.
7. Staf **lain** mempublikasikannya. Peserta menerima notifikasi.

### Reguler IRT

1. Buat event Reguler dengan metode **IRT 2PL**, susun mapel dan paket soal seperti biasa.
2. Setelah jendela ujian mapel ditutup, jalankan **Kalibrasi IRT** di menu Try Out & IRT.
3. Hitung dan publikasikan peringkat di menu Ranking seperti biasa.

## 6. Akses VIP dan evaluasi berbayar

- Di event IRT, pendaftaran VIP ditutup saat event dimulai.
- Peserta VIP mendapat evaluasi dan pembahasan.
- Peserta Gratis melihat skor, peringkat, dan statistik. Setelah event berakhir bisa membeli akses evaluasi **Rp15.000** untuk satu event; verifikasi memakai alur QRIS yang sudah ada.
- Pembelian tidak mengubah skor atau peringkat.
- Kunci pembahasan yang sudah ada tetap berlaku.

## 7. Audit dan pengujian

- Tiap kalibrasi, peringkat, publikasi, paket, dan tagihan tercatat (versi run atau `audit_logs`).
- Uji matematika IRT: `tests/irt.test.mjs` (bagian dari `npm test`).
