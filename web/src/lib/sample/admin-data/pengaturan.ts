/**
 * DATA DEMO — pengaturan sistem (UI-ADM-21, FR-16-08).
 * Nilai awal mengikuti Requirement Baseline (WV) & Decision Register (DEC).
 */

import type { IconName } from "@/components/ui/icon";

export type SettingValue = string | number | boolean;

export type SettingField = {
  key: string;
  label: string;
  hint?: string;
  type: "text" | "email" | "number" | "toggle" | "select" | "textarea";
  default: SettingValue;
  min?: number;
  max?: number;
  unit?: string;
  options?: { value: string; label: string }[];
  /** Pengaturan kritis: wajib konfirmasi + alasan saat disimpan. */
  critical?: boolean;
};

export type SettingGroup = {
  id: string;
  label: string;
  desc: string;
  icon: IconName;
  fields: SettingField[];
};

export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: "umum",
    label: "Umum",
    desc: "Identitas situs dan kontak yang tampil ke peserta.",
    icon: "home",
    fields: [
      { key: "general.site_name", label: "Nama kompetisi", type: "text", default: "Aksara Champion", hint: "WV-01" },
      { key: "general.contact_email", label: "Email kontak", type: "email", default: "halo@aksarachampions.com" },
      { key: "general.contact_whatsapp", label: "WhatsApp panitia", type: "text", default: "" },
      { key: "general.instagram", label: "Instagram", type: "text", default: "@aksarachampion" },
      { key: "general.tiktok", label: "TikTok", type: "text", default: "@aksarachampion" },
      {
        key: "general.timezone",
        label: "Zona waktu tampilan",
        type: "select",
        default: "Asia/Jakarta",
        options: [
          { value: "Asia/Jakarta", label: "WIB (Asia/Jakarta)" },
          { value: "Asia/Makassar", label: "WITA (Asia/Makassar)" },
          { value: "Asia/Jayapura", label: "WIT (Asia/Jayapura)" },
        ],
        hint: "Server tetap menyimpan UTC (WV-33).",
      },
      { key: "general.maintenance", label: "Mode pemeliharaan", type: "toggle", default: false, critical: true, hint: "Peserta melihat halaman pemeliharaan; staf tetap bisa masuk." },
    ],
  },
  {
    id: "pendaftaran",
    label: "Pendaftaran",
    desc: "Batas mapel, mode gratis bersyarat, dan harga VIP default.",
    icon: "clipboard",
    fields: [
      { key: "registration.max_subjects", label: "Batas mapel per pendaftaran", type: "number", default: 5, min: 1, max: 10, unit: "mapel", hint: "Gratis 5, VIP 5 (WV-10). Dapat ditimpa per event." },
      { key: "registration.free_enabled", label: "Mode pendaftaran gratis", type: "toggle", default: true, hint: "Pendaftaran gratis bersyarat (WV-07)." },
      { key: "registration.free_requires_review", label: "Persyaratan gratis ditinjau panitia", type: "toggle", default: true },
      {
        key: "registration.free_requirements",
        label: "Teks persyaratan gratis",
        type: "textarea",
        default: "Follow Instagram @aksarachampion, bagikan poster ke 3 grup, lalu unggah tangkapan layar sebagai bukti.",
      },
      { key: "registration.vip_price", label: "Harga VIP default", type: "number", default: 30000, min: 0, max: 1000000, unit: "Rp", critical: true, hint: "WV-08: Rp35.000 per pendaftaran event." },
      { key: "registration.close_hours_before_exam", label: "Tutup pendaftaran sebelum ujian", type: "number", default: 72, min: 0, max: 336, unit: "jam" },
    ],
  },
  {
    id: "pembayaran",
    label: "Pembayaran QRIS",
    desc: "Provider aktif dan masa berlaku tagihan VIP (DEC-06).",
    icon: "qr",
    fields: [
      {
        key: "payment.provider",
        label: "Provider aktif",
        type: "select",
        default: "DANA_DYNAMIC",
        critical: true,
        options: [
          { value: "DANA_DYNAMIC", label: "QRIS dinamis by Dana (webhook)" },
          { value: "AGGREGATOR", label: "Payment aggregator QRIS (webhook)" },
          { value: "STATIC_MANUAL", label: "QRIS statis + verifikasi manual" },
        ],
      },
      { key: "payment.invoice_expiry_minutes", label: "Masa berlaku tagihan", type: "number", default: 60, min: 15, max: 1440, unit: "menit", critical: true },
      { key: "payment.manual_fallback", label: "Verifikasi manual sebagai cadangan", type: "toggle", default: true, hint: "Panitia dapat memverifikasi bila webhook gagal (wajib alasan)." },
      { key: "payment.anomaly_alert", label: "Peringatan anomali nominal", type: "toggle", default: true },
      { key: "payment.reminder_minutes", label: "Pengingat sebelum tagihan kedaluwarsa", type: "number", default: 15, min: 5, max: 120, unit: "menit" },
    ],
  },
  {
    id: "ujian",
    label: "Ujian",
    desc: "Akses sesi, toleransi jaringan, autosave, dan heartbeat.",
    icon: "clock",
    fields: [
      { key: "exam.open_before_minutes", label: "Ruang tunggu dibuka sebelum mulai", type: "number", default: 15, min: 0, max: 60, unit: "menit" },
      {
        key: "exam.grace_period_seconds",
        label: "Grace period jaringan (DEC-33)",
        type: "select",
        default: "30",
        critical: true,
        options: [
          { value: "0", label: "0 detik" },
          { value: "30", label: "30 detik (rekomendasi)" },
          { value: "60", label: "60 detik" },
        ],
        hint: "Untuk jawaban yang terkirim sebelum deadline tetapi tiba terlambat.",
      },
      { key: "exam.single_session", label: "Satu sesi ujian aktif (DEC-24)", type: "toggle", default: true, critical: true, hint: "Sesi lain otomatis dikeluarkan dan dicatat." },
      { key: "exam.autosave_seconds", label: "Interval autosave jawaban", type: "number", default: 10, min: 5, max: 60, unit: "detik" },
      { key: "exam.heartbeat_seconds", label: "Interval heartbeat", type: "number", default: 30, min: 10, max: 120, unit: "detik" },
      { key: "exam.default_questions", label: "Jumlah soal default per mapel", type: "number", default: 30, min: 10, max: 100, unit: "soal", hint: "WV-16" },
      { key: "exam.default_duration", label: "Durasi default", type: "number", default: 120, min: 30, max: 240, unit: "menit", hint: "WV-17: 120 menit; Penalaran 90 menit (per mapel)." },
    ],
  },
  {
    id: "sertifikat",
    label: "Sertifikat",
    desc: "Penomoran, penandatangan, dan verifikasi QR.",
    icon: "medal",
    fields: [
      { key: "certificate.number_prefix", label: "Prefiks nomor sertifikat", type: "text", default: "AC-2612" },
      { key: "certificate.signer_name", label: "Nama penandatangan", type: "text", default: "Nadia Kusumawardani" },
      { key: "certificate.signer_title", label: "Jabatan penandatangan", type: "text", default: "Ketua Panitia Aksara Champion" },
      { key: "certificate.participation_requires_submit", label: "Partisipasi wajib mengumpulkan ujian", type: "toggle", default: true, hint: "DEC-25 (TBD)." },
      { key: "certificate.qr_verification", label: "QR verifikasi publik", type: "toggle", default: true },
      { key: "certificate.auto_issue", label: "Terbitkan otomatis setelah ranking dipublikasikan", type: "toggle", default: false },
    ],
  },
  {
    id: "notifikasi",
    label: "Notifikasi & email",
    desc: "Pengirim email dan jadwal pengingat.",
    icon: "mail",
    fields: [
      { key: "notification.sender_name", label: "Nama pengirim", type: "text", default: "Aksara Champion" },
      { key: "notification.sender_email", label: "Email pengirim", type: "email", default: "no-reply@aksarachampions.com" },
      { key: "notification.reply_to", label: "Balas ke", type: "email", default: "halo@aksarachampions.com" },
      { key: "notification.exam_reminder_hours", label: "Pengingat ujian", type: "number", default: 24, min: 1, max: 168, unit: "jam sebelum" },
      { key: "notification.whatsapp", label: "Kirim juga via WhatsApp", type: "toggle", default: false },
      { key: "notification.result_email", label: "Email saat hasil dipublikasikan", type: "toggle", default: true },
    ],
  },
  {
    id: "keamanan",
    label: "Keamanan",
    desc: "Kebijakan kata sandi, sesi staf, MFA, dan batas login.",
    icon: "shield",
    fields: [
      { key: "security.password_min_length", label: "Panjang minimum kata sandi", type: "number", default: 8, min: 8, max: 64, unit: "karakter" },
      { key: "security.password_complexity", label: "Wajib huruf besar, angka & simbol", type: "toggle", default: false },
      { key: "security.staff_session_timeout", label: "Batas sesi staf tanpa aktivitas", type: "number", default: 60, min: 15, max: 720, unit: "menit" },
      { key: "security.staff_mfa_required", label: "MFA wajib untuk semua staf", type: "toggle", default: true, critical: true },
      { key: "security.login_max_attempts", label: "Batas percobaan login", type: "number", default: 5, min: 3, max: 10, unit: "kali" },
      { key: "security.lockout_minutes", label: "Durasi kunci akun", type: "number", default: 15, min: 5, max: 1440, unit: "menit" },
      { key: "security.rate_limit_per_minute", label: "Rate limit API per IP", type: "number", default: 120, min: 30, max: 1000, unit: "permintaan/menit", critical: true },
    ],
  },
];

export const ALL_FIELDS = SETTING_GROUPS.flatMap((g) => g.fields);

export const defaultSettings: Record<string, SettingValue> = Object.fromEntries(
  ALL_FIELDS.map((f) => [f.key, f.default]),
);

/** Nilai tersimpan saat ini (sedikit berbeda dari default). */
export const savedSettings: Record<string, SettingValue> = {
  ...defaultSettings,
  "registration.close_hours_before_exam": 72,
  "notification.whatsapp": true,
};

export type SettingChange = {
  id: string;
  at: string;
  actor: string;
  key: string;
  before: string;
  after: string;
  reason: string | null;
};

export const settingHistory: SettingChange[] = [
  { id: "SC-18", at: "2026-12-08T14:20:00+07:00", actor: "Artha Pratama", key: "notification.whatsapp", before: "Nonaktif", after: "Aktif", reason: null },
  { id: "SC-17", at: "2026-12-05T10:02:00+07:00", actor: "Nadia Kusumawardani", key: "exam.grace_period_seconds", before: "0 detik", after: "30 detik (rekomendasi)", reason: "Mengikuti keputusan DEC-33: 30 detik." },
  { id: "SC-16", at: "2026-12-01T09:15:00+07:00", actor: "Artha Pratama", key: "payment.invoice_expiry_minutes", before: "30 menit", after: "60 menit", reason: "Menyesuaikan rekomendasi provider QRIS Dana." },
  { id: "SC-15", at: "2026-11-28T16:40:00+07:00", actor: "Artha Pratama", key: "certificate.number_prefix", before: "AC-2610", after: "AC-2612", reason: null },
  { id: "SC-14", at: "2026-11-20T08:30:00+07:00", actor: "Nadia Kusumawardani", key: "security.staff_mfa_required", before: "Nonaktif", after: "Aktif", reason: "Persiapan hari-H; semua staf wajib MFA." },
  { id: "SC-13", at: "2026-11-12T11:05:00+07:00", actor: "Artha Pratama", key: "registration.vip_price", before: "Rp100.000", after: "Rp35.000", reason: "Mengikuti catatan client (WV-08)." },
  { id: "SC-12", at: "2026-11-02T13:50:00+07:00", actor: "Artha Pratama", key: "registration.close_hours_before_exam", before: "48 jam", after: "72 jam", reason: null },
];
