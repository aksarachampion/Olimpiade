import type { IconName } from "@/components/ui/icon";

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  /** Kode halaman di FSD D.1 (keterlacakan). */
  ui?: string;
};

export type NavGroup = { title: string; items: NavItem[] };

/**
 * Menu area peserta mengikuti FSD D.3 (UI-PAR-01..19) dan flowchart klien
 * FC-03: Dashboard → Pilih Event · Merchandise · Leaderboard Poin Loyalti.
 */
export const pesertaNav: NavGroup[] = [
  {
    title: "Utama",
    items: [
      { href: "/beranda", label: "Beranda", icon: "home", ui: "UI-PAR-01" },
      { href: "/event", label: "Pilih Event", icon: "calendar", ui: "UI-PAR-03" },
      { href: "/kompetisi", label: "Kompetisi Saya", icon: "clipboard", ui: "UI-PAR-06" },
      { href: "/pembayaran", label: "Pembayaran", icon: "qr" },
    ],
  },
  {
    title: "Hasil",
    items: [
      { href: "/hasil", label: "Hasil Ujian", icon: "medal", ui: "UI-PAR-10" },
      { href: "/leaderboard", label: "Leaderboard", icon: "flag", ui: "UI-PAR-11" },
      { href: "/sertifikat", label: "Sertifikat", icon: "card", ui: "UI-PAR-13" },
    ],
  },
  {
    title: "Info",
    items: [
      { href: "/pengumuman", label: "Pengumuman", icon: "info", ui: "UI-PAR-12" },
      { href: "/notifikasi", label: "Notifikasi", icon: "bell", ui: "UI-PAR-17" },
    ],
  },
  {
    title: "Lainnya",
    items: [
      { href: "/twibbon", label: "Twibbon", icon: "image" },
      { href: "/merchandise", label: "Merchandise", icon: "bag", ui: "UI-PAR-15" },
      { href: "/loyalti", label: "Poin Loyalti", icon: "star", ui: "UI-PAR-16" },
      { href: "/sobat-aksara", label: "Sobat Aksara", icon: "users" },
    ],
  },
  {
    title: "Akun",
    items: [
      { href: "/profil", label: "Profil", icon: "user", ui: "UI-PAR-02" },
      { href: "/pengaturan", label: "Pengaturan Akun", icon: "lock", ui: "UI-PAR-18" },
    ],
  },
];

/** Daftar datar semua menu peserta. */
export const pesertaNavFlat: NavItem[] = pesertaNav.flatMap((g) => g.items);

// Kompatibilitas dengan kode lama.
export const mainNav: NavItem[] = pesertaNav[0].items;
export const otherNav: NavItem[] = pesertaNav[3].items;

/* ---------------- Panel admin (FSD D.4, UI-ADM-01..21) ---------------- */

export type AdminNavItem = NavItem & {
  /** true = hanya SUPER_ADMIN (UI-ADM-03, 20, 21). */
  superOnly?: boolean;
  /** true = hanya SUPER_ADMIN & ADMIN (bukan EXAMINER), sesuai STAFF_ROLES di API. */
  staffOnly?: boolean;
};
export type AdminNavGroup = { title: string; items: AdminNavItem[] };

export const adminNavGroups: AdminNavGroup[] = [
  {
    title: "Ringkasan",
    items: [{ href: "/admin", label: "Dashboard", icon: "home", ui: "UI-ADM-01" }],
  },
  {
    title: "Peserta",
    items: [
      { href: "/admin/peserta", label: "Peserta", icon: "user", ui: "UI-ADM-02", staffOnly: true },
      { href: "/admin/pendaftaran", label: "Pendaftaran", icon: "clipboard", ui: "UI-ADM-07", staffOnly: true },
      { href: "/admin/pendaftaran/bukti", label: "Bukti & Benefit VIP", icon: "check", ui: "UI-ADM-07B", staffOnly: true },
      { href: "/admin/jalur", label: "Jalur Gratis & VIP", icon: "layers", ui: "UI-ADM-07C", staffOnly: true },
      { href: "/admin/pembayaran", label: "Pembayaran", icon: "qr", ui: "UI-ADM-08", staffOnly: true },
    ],
  },
  {
    title: "Event & Ujian",
    items: [
      { href: "/admin/event", label: "Event", icon: "calendar", ui: "UI-ADM-06", staffOnly: true },
      { href: "/admin/kalender", label: "Kalender Agenda", icon: "calendar", ui: "UI-ADM-06", staffOnly: true },
      { href: "/admin/ujian", label: "Pelaksanaan Ujian", icon: "clock", ui: "UI-ADM-11" },
      { href: "/admin/jenjang", label: "Jenjang", icon: "flag", ui: "UI-ADM-04", staffOnly: true },
      { href: "/admin/mapel", label: "Mata Pelajaran", icon: "book", ui: "UI-ADM-05", staffOnly: true },
    ],
  },
  {
    title: "Soal & Penilaian",
    items: [
      { href: "/admin/bank-soal", label: "Bank Soal", icon: "layers", ui: "UI-ADM-09" },
      { href: "/admin/soal", label: "Kelola Soal", icon: "edit", ui: "UI-ADM-10" },
      { href: "/admin/penilaian", label: "Penilaian", icon: "check", ui: "UI-ADM-12" },
      { href: "/admin/tryout", label: "Try Out & IRT", icon: "check", ui: "UI-ADM-12", staffOnly: true },
      { href: "/admin/ranking", label: "Ranking", icon: "medal", ui: "UI-ADM-13", staffOnly: true },
      { href: "/admin/leaderboard", label: "Kelola Leaderboard", icon: "flag", staffOnly: true },
      { href: "/admin/hadiah", label: "Big & Main Reward", icon: "star", staffOnly: true },
      { href: "/admin/medali", label: "Distribusi Medal", icon: "medal", ui: "UI-ADM-13B", staffOnly: true },
      { href: "/admin/sertifikat", label: "Sertifikat", icon: "card", ui: "UI-ADM-14", staffOnly: true },
      { href: "/admin/pembahasan", label: "Pembahasan Soal", icon: "book", staffOnly: true },
    ],
  },
  {
    title: "Engagement",
    items: [
      { href: "/admin/merchandise", label: "Merchandise", icon: "bag", ui: "UI-ADM-15", staffOnly: true },
      { href: "/admin/loyalti", label: "Poin Loyalti", icon: "star", ui: "UI-ADM-16", staffOnly: true },
      { href: "/admin/pengumuman", label: "Pengumuman", icon: "info", ui: "UI-ADM-17", staffOnly: true },
      { href: "/admin/notifikasi", label: "Notifikasi", icon: "bell", ui: "UI-ADM-18", staffOnly: true },
      { href: "/admin/affiliate", label: "Affiliate", icon: "users", staffOnly: true },
    ],
  },
  {
    title: "Sistem",
    items: [
      { href: "/admin/laporan", label: "Laporan & Ekspor", icon: "download", ui: "UI-ADM-19", staffOnly: true },
      { href: "/admin/pengguna", label: "Pengguna Staf", icon: "shield", ui: "UI-ADM-03", superOnly: true },
      { href: "/admin/audit", label: "Audit Log", icon: "warning", ui: "UI-ADM-20", superOnly: true },
      { href: "/admin/pengaturan", label: "Pengaturan Sistem", icon: "settings", ui: "UI-ADM-21", superOnly: true },
      // Semua staf (termasuk EXAMINER): ganti password sendiri.
      { href: "/admin/akun", label: "Akun Saya", icon: "lock", ui: "UI-ADM-22" },
    ],
  },
];

/** Kompatibilitas lama. */
export const adminNav: NavItem[] = adminNavGroups.flatMap((g) => g.items);
