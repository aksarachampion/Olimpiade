// DATA CONTOH: pengumuman untuk peserta (belum terhubung ke backend).
// Produksi: diambil dari tabel `announcements` via API-NTF-03 (status PUBLISHED).

export type AnnouncementCategory =
  | "Jadwal"
  | "Panduan"
  | "Hasil"
  | "Pembayaran"
  | "Tips"
  | "Merchandise"
  | "Loyalti";

export type Announcement = {
  slug: string;
  title: string;
  /** Tanggal terbit (ISO, WIB). */
  publishedAt: string;
  event: string;
  category: AnnouncementCategory;
  summary: string;
  /** Isi lengkap: tiap elemen satu paragraf. */
  body: string[];
  /** Langkah/poin penting opsional, tampil sebagai daftar. */
  points?: string[];
  /** Tautan aksi terkait di dalam aplikasi. */
  cta?: { label: string; href: string };
  pinned?: boolean;
};

export const EVENT_DESEMBER = "Aksara Champion Desember 2026";
export const EVENT_UMUM = "Umum";

export const announcementCategoryTone: Record<
  AnnouncementCategory,
  "blue" | "lime" | "navy" | "green" | "amber" | "red" | "gray"
> = {
  Jadwal: "blue",
  Panduan: "navy",
  Hasil: "green",
  Pembayaran: "amber",
  Tips: "gray",
  Merchandise: "lime",
  Loyalti: "lime",
};

export const announcementsList: Announcement[] = [
  {
    slug: "jadwal-ujian-desember-2026-terbit",
    title: "Jadwal ujian Aksara Champion Desember 2026 sudah terbit",
    publishedAt: "2026-12-09T09:00:00+07:00",
    event: EVENT_DESEMBER,
    category: "Jadwal",
    pinned: true,
    summary:
      "Ujian berlangsung 27–29 Desember 2026. Cek jam tiap mapel pilihanmu di Kompetisi Saya dan pastikan perangkat siap sejak H-1.",
    body: [
      "Halo, Champion! Jadwal resmi ujian Aksara Champion Desember 2026 untuk jenjang SD, SMP, dan SMA/SMK sudah terbit. Ujian dilaksanakan secara online selama tiga hari, 27–29 Desember 2026.",
      "Setiap mapel berlangsung 120 menit. Ruang ujian dibuka 30 menit sebelum jadwal mulai agar kamu bisa memeriksa koneksi dan perangkat. Jadwal per mapel yang kamu pilih tampil di halaman Kompetisi Saya.",
      "Peserta yang terlambat masuk tetap bisa mengerjakan, tetapi waktu tidak diperpanjang. Simpan jadwal ini dan aktifkan pengingat agar tidak terlewat.",
    ],
    points: [
      "Sabtu, 27 Des: sesi pagi 08.00 WIB dan sesi siang 13.00 WIB",
      "Minggu, 28 Des: sesi pagi 08.00 WIB dan sesi siang 13.00 WIB",
      "Senin, 29 Des: sesi pagi 08.00 WIB",
      "Ruang ujian dibuka 30 menit sebelum jadwal",
    ],
    cta: { label: "Lihat jadwal saya", href: "/kompetisi" },
  },
  {
    slug: "buku-panduan-peserta",
    title: "Buku panduan peserta bisa diunduh",
    publishedAt: "2026-12-07T10:00:00+07:00",
    event: EVENT_DESEMBER,
    category: "Panduan",
    summary:
      "Panduan berisi tata tertib, cara masuk ruang ujian, aturan jawaban, dan kontak bantuan panitia. Wajib dibaca sebelum hari H.",
    body: [
      "Buku panduan peserta Aksara Champion Desember 2026 kini tersedia. Panduan ini menjelaskan alur dari login hingga melihat hasil, termasuk tata tertib yang berlaku selama ujian.",
      "Bacalah bagian 'Saat ujian berlangsung' dengan teliti: jawaban tersimpan otomatis setiap kali kamu memilih opsi, dan kamu bisa menandai soal untuk ditinjau kembali sebelum mengumpulkan.",
      "Jika ada kendala teknis saat ujian, hubungi panitia melalui kontak bantuan yang tercantum di halaman terakhir panduan.",
    ],
    points: [
      "Tata tertib dan sanksi pelanggaran",
      "Cara masuk ruang ujian dan memulai mapel",
      "Aturan penilaian dan penentuan peringkat",
      "Kontak bantuan panitia",
    ],
    cta: { label: "Buka Kompetisi Saya", href: "/kompetisi" },
  },
  {
    slug: "pembayaran-vip-via-qris",
    title: "Pembayaran VIP kini bisa lewat QRIS",
    publishedAt: "2026-12-04T13:30:00+07:00",
    event: EVENT_DESEMBER,
    category: "Pembayaran",
    summary:
      "Bayar pendaftaran VIP Rp30.000 cukup dengan scan QRIS dari aplikasi bank atau e-wallet apa pun. Status lunas terverifikasi otomatis.",
    body: [
      "Untuk memudahkan pendaftaran VIP, pembayaran kini mendukung QRIS. Kamu bisa membayar dengan aplikasi mobile banking atau e-wallet yang mendukung QRIS.",
      "Kode QRIS berlaku 24 jam sejak tagihan dibuat. Jika kedaluwarsa, buat tagihan baru dari halaman pendaftaran. Setelah pembayaran berhasil, status pendaftaran berubah menjadi Aktif dan invoice bisa diunduh.",
    ],
    points: [
      "Biaya VIP: Rp30.000 per peserta",
      "QRIS berlaku 24 jam",
      "Verifikasi otomatis, tanpa unggah bukti transfer",
    ],
    cta: { label: "Ke halaman pendaftaran", href: "/event/daftar" },
  },
  {
    slug: "tips-menyiapkan-perangkat-ujian",
    title: "5 tips menyiapkan perangkat sebelum ujian",
    publishedAt: "2026-12-08T15:00:00+07:00",
    event: EVENT_UMUM,
    category: "Tips",
    summary:
      "Gunakan browser terbaru, isi daya baterai, dan pastikan koneksi stabil. Simak lima langkah sederhana agar ujian berjalan lancar.",
    body: [
      "Ujian Aksara Champion bisa dikerjakan dari HP, tablet, atau laptop. Agar tidak terganggu kendala teknis, siapkan perangkatmu sehari sebelum ujian.",
      "Jika koneksi terputus di tengah ujian, jangan panik. Buka kembali halaman ujian: sisa waktu dan jawabanmu tetap tersimpan.",
    ],
    points: [
      "Perbarui browser (Chrome, Safari, atau Edge versi terbaru)",
      "Isi daya baterai minimal 80% atau sambungkan ke charger",
      "Gunakan Wi-Fi atau sinyal data yang stabil",
      "Tutup aplikasi lain dan matikan notifikasi",
      "Masuk ruang ujian 30 menit sebelum jadwal",
    ],
  },
  {
    slug: "hasil-diumumkan-h-plus-1",
    title: "Hasil ujian diumumkan H+1 setelah tiap mapel",
    publishedAt: "2026-12-06T08:00:00+07:00",
    event: EVENT_DESEMBER,
    category: "Hasil",
    summary:
      "Nilai, peringkat, dan sertifikat tampil di menu Hasil & Sertifikat satu hari setelah ujian mapel tersebut selesai.",
    body: [
      "Hasil setiap mapel diumumkan satu hari setelah ujian mapel tersebut. Misalnya, hasil Matematika (27 Desember) tampil pada 28 Desember 2026.",
      "Di menu Hasil & Sertifikat kamu bisa melihat nilai, peringkat nasional dan per jenjang, serta mengunduh sertifikat atau piagam sesuai pencapaianmu.",
      "Peringkat ditentukan dari nilai tertinggi. Jika nilai sama, peserta dengan waktu pengerjaan lebih singkat berada di atas.",
    ],
    cta: { label: "Buka Hasil & Sertifikat", href: "/hasil" },
  },
  {
    slug: "merchandise-edisi-desember",
    title: "Merchandise edisi Desember 2026 telah dibuka",
    publishedAt: "2026-12-03T11:00:00+07:00",
    event: EVENT_DESEMBER,
    category: "Merchandise",
    summary:
      "Kaus, tumbler, dan medali edisi khusus Desember tersedia dalam jumlah terbatas. Peserta VIP mendapat potongan harga.",
    body: [
      "Rayakan partisipasimu dengan merchandise resmi edisi Desember 2026. Tersedia kaus, tumbler, dan medali dengan desain khusus musim ini.",
      "Stok terbatas dan pemesanan ditutup pada 31 Desember 2026. Peserta VIP mendapatkan potongan harga yang otomatis diterapkan saat checkout.",
    ],
    cta: { label: "Lihat merchandise", href: "/merchandise" },
  },
  {
    slug: "loyalti-poin-instagram",
    title: "Kumpulkan poin loyalti lewat Instagram",
    publishedAt: "2026-12-01T09:00:00+07:00",
    event: EVENT_UMUM,
    category: "Loyalti",
    summary:
      "Ikuti akun Instagram resmi, bagikan poster event, dan tandai teman untuk mendapat poin tambahan. Poin dicatat manual oleh panitia.",
    body: [
      "Program loyalti kini mencakup aktivitas di Instagram. Ikuti akun resmi Aksara Champion, bagikan poster event ke story, dan tandai teman yang ikut mendaftar.",
      "Poin dari aktivitas Instagram diverifikasi dan dicatat manual oleh panitia dalam 3 hari kerja. Peringkat loyalti terpisah dari peringkat nilai ujian.",
    ],
    points: [
      "Ikuti akun resmi: +20 poin",
      "Bagikan poster ke story: +30 poin",
      "Teman yang kamu ajak mendaftar: +50 poin",
    ],
    cta: { label: "Lihat poin loyalti", href: "/loyalti" },
  },
];

export function findAnnouncement(slug: string) {
  return announcementsList.find((a) => a.slug === slug);
}

/** Format tanggal gaya Indonesia, zona WIB (aman untuk server & client). */
export function formatAnnouncementDate(iso: string) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}
