// DATA CONTOH untuk tampilan (belum terhubung ke backend).
// Akan diganti dengan data dari database/API per modul pada phase berikutnya.
// Data contoh khusus halaman tertentu disimpan di src/lib/sample/<halaman>.ts.

export const currentEvent = {
  name: "Aksara Champion Desember 2026",
  level: "SMA/SMK",
  tier: "VIP" as const,
  status: "Aktif",
  paymentLabel: "Lunas · Rp30.000",
  subjectsChosen: 5, // awal; ditambah mapel tambahan (lib/demo)
  subjectsMax: 10,
};

export const nextExam = {
  subject: "Matematika",
  level: "SMA/SMK",
  dateLabel: "Sabtu, 27 Des 2026",
  timeLabel: "08.00–10.00 WIB",
  questions: 30,
  durationMinutes: 120,
  countdown: { days: "02", hours: "14", minutes: "36" },
};

export type ScheduledSubject = {
  code: string;
  name: string;
  durationMinutes: number;
  when: string;
};

export const mySubjects: ScheduledSubject[] = [
  { code: "MAT", name: "Matematika", durationMinutes: 120, when: "Sab, 27 Des · 08.00 WIB" },
  { code: "FIS", name: "Fisika", durationMinutes: 120, when: "Sab, 27 Des · 13.00 WIB" },
  { code: "KIM", name: "Kimia", durationMinutes: 120, when: "Min, 28 Des · 08.00 WIB" },
  { code: "BIO", name: "Biologi", durationMinutes: 120, when: "Min, 28 Des · 13.00 WIB" },
  { code: "ING", name: "Bahasa Inggris", durationMinutes: 120, when: "Sen, 29 Des · 08.00 WIB" },
];

export const stats = {
  loyaltyPoints: 1240,
  loyaltyRank: 18,
  certificates: 2,
};

export type AppNotification = {
  title: string;
  body: string;
  unread: boolean;
  /** Tujuan saat diklik (notifikasi biasa). */
  href?: string;
  /** "gift" membuka modal hadiah alih-alih berpindah halaman. */
  kind?: "gift";
  /** Waktu notifikasi dibuat (ISO, WIB). */
  time?: string;
};

export const notifications: AppNotification[] = [
  {
    title: "Kamu dapat hadiah!",
    body: "Panitia mengirim hadiah partisipasi. Ketuk untuk membuka.",
    unread: true,
    kind: "gift",
    time: "2026-12-10T08:15:00+07:00",
  },
  {
    title: "Pembayaran VIP berhasil",
    body: "Pendaftaranmu sudah aktif. Invoice dapat diunduh.",
    unread: true,
    href: "/event/daftar",
    time: "2026-12-05T10:20:00+07:00",
  },
  {
    title: "Jadwal ujian sudah terbit",
    body: "Cek 5 mapelmu di Kompetisi Saya.",
    unread: true,
    href: "/kompetisi",
    time: "2026-12-09T09:05:00+07:00",
  },
  {
    title: "Poin loyalti bertambah",
    body: "+50 poin dari teman yang kamu ajak mendaftar.",
    unread: true,
    href: "/loyalti",
    time: "2026-12-10T07:30:00+07:00",
  },
  {
    title: "Pengumuman baru: tips perangkat",
    body: "5 langkah menyiapkan HP atau laptop sebelum ujian.",
    unread: false,
    href: "/pengumuman/tips-menyiapkan-perangkat-ujian",
    time: "2026-12-08T15:05:00+07:00",
  },
  {
    title: "Buku panduan peserta tersedia",
    body: "Baca tata tertib dan cara masuk ruang ujian.",
    unread: false,
    href: "/pengumuman/buku-panduan-peserta",
    time: "2026-12-07T10:05:00+07:00",
  },
  {
    title: "Tagihan VIP dibuat",
    body: "Bayar Rp30.000 via QRIS dalam 24 jam.",
    unread: false,
    href: "/event/daftar",
    time: "2026-12-05T10:12:00+07:00",
  },
];

export const announcements = [
  {
    title: "Hasil diumumkan 1 hari setelah ujian",
    body: "Ranking dan nilai tampil di menu Hasil & Sertifikat pada H+1.",
    icon: "medal" as const,
  },
  {
    title: "Jawaban tersimpan otomatis",
    body: "Jika koneksi terputus, buka kembali halaman ujian. Sisa waktu dan jawabanmu tetap aman.",
    icon: "shield" as const,
  },
];

/** Format angka gaya Indonesia: 1240 → "1.240". */
export function formatNumber(n: number) {
  return new Intl.NumberFormat("id-ID").format(n);
}

/* ---------- Perjalanan peserta (status bar Terdaftar → Ujian → Selesai) ---------- */

export type JourneyExam = {
  code: string; // dipakai di /ujian/[kode]
  name: string;
  startsAt: string; // ISO dengan zona WIB
  durationMinutes: number;
};

/** Ruang ujian dibuka sekian menit sebelum jadwal mulai. */
export const EXAM_OPENS_BEFORE_MINUTES = 30;

export const journey = {
  /** Langkah 1–3 alur FC-01..FC-04 (waktu selesai tiap langkah). */
  profileCompletedAt: "2026-12-03T19:40:00+07:00",
  eventChosenAt: "2026-12-05T09:58:00+07:00",
  subjectsChosenAt: "2026-12-05T10:05:00+07:00",
  registrationType: "VIP" as "VIP" | "FREE",
  registeredAt: "2026-12-05T10:12:00+07:00",
  /** "verified" = VIP lunas / gratis disetujui; "pending" = menunggu bayar/tinjauan. */
  registrationState: "verified" as "verified" | "pending",
  exams: [
    { code: "mat", name: "Matematika", startsAt: "2026-12-27T08:00:00+07:00", durationMinutes: 120 },
    { code: "fis", name: "Fisika", startsAt: "2026-12-27T13:00:00+07:00", durationMinutes: 120 },
    { code: "kim", name: "Kimia", startsAt: "2026-12-28T08:00:00+07:00", durationMinutes: 120 },
    { code: "bio", name: "Biologi", startsAt: "2026-12-28T13:00:00+07:00", durationMinutes: 120 },
    { code: "ing", name: "Bahasa Inggris", startsAt: "2026-12-29T08:00:00+07:00", durationMinutes: 120 },
  ] satisfies JourneyExam[],
};
