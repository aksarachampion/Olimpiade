// DATA CONTOH panel admin — Notification Management (UI-ADM-18, M-13).
// Belum terhubung ke backend (API-NTF-05). Email gagal di-retry maks. 3 kali (E1).

import type { JenjangKey } from "./pengumuman";

export type Channel = "EMAIL" | "IN_APP";
export const channelLabel: Record<Channel, string> = { EMAIL: "Email", IN_APP: "In-app" };

export type RegStatusFilter = "ALL" | "ACTIVE" | "AWAITING_PAYMENT" | "PENDING_REVIEW";
export type RegTypeFilter = "ALL" | "VIP" | "GRATIS";

/** Jumlah peserta per event & jenjang (dasar perkiraan penerima). */
export const recipientBase: Record<string, Record<JenjangKey, number>> = {
  "evt-des26": { "SD/MI": 742, "SMP/MTs": 1018, "SMA/SMK": 1136, "Perguruan Tinggi": 186 },
  "evt-jul26": { "SD/MI": 615, "SMP/MTs": 884, "SMA/SMK": 952, "Perguruan Tinggi": 121 },
  "evt-mar27": { "SD/MI": 0, "SMP/MTs": 0, "SMA/SMK": 0, "Perguruan Tinggi": 0 },
};
/** Total akun peserta terverifikasi (audiens Semua peserta). */
export const ALL_PARTICIPANT_ACCOUNTS = 4386;

/** Proporsi status pendaftaran & jenis pada event berjalan. */
export const statusShare: Record<Exclude<RegStatusFilter, "ALL">, number> = {
  ACTIVE: 0.71,
  AWAITING_PAYMENT: 0.12,
  PENDING_REVIEW: 0.17,
};
export const typeShare: Record<Exclude<RegTypeFilter, "ALL">, number> = { VIP: 0.38, GRATIS: 0.62 };

/** Batas provider email per menit (bertahap, E2). */
export const EMAIL_RATE_PER_MIN = 500;

/** Variabel template yang valid. */
export const TEMPLATE_VARS = ["nama", "event", "jenjang", "tanggal_ujian", "tautan"] as const;

export type BroadcastStatus = "QUEUED" | "RUNNING" | "DONE" | "FAILED" | "SCHEDULED" | "CANCELLED";

export type Broadcast = {
  id: string;
  title: string;
  body: string;
  audienceLabel: string;
  channels: Channel[];
  recipients: number;
  sent: number;
  failed: number;
  opened: number;
  status: BroadcastStatus;
  scheduledAt: string | null;
  createdAt: string;
  createdBy: string;
};

const staff = ["Dewi Anggraini", "Rizky Maulana", "Sri Wahyuni"];
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

type BSeed = [string, string, Channel[], number, BroadcastStatus, string];
const bSeeds: BSeed[] = [
  ["Pendaftaran Desember 2026 dibuka", "Semua peserta", ["EMAIL", "IN_APP"], 4102, "DONE", "2026-11-01T08:05:00+07:00"],
  ["Ingat verifikasi email Anda", "Semua peserta · belum verifikasi", ["EMAIL"], 612, "DONE", "2026-11-03T10:00:00+07:00"],
  ["Syarat jalur gratis: cara unggah bukti", "Desember 2026 · Ditinjau", ["EMAIL", "IN_APP"], 488, "DONE", "2026-11-05T13:30:00+07:00"],
  ["Tagihan VIP Anda belum dibayar", "Desember 2026 · Menunggu bayar", ["EMAIL", "IN_APP"], 356, "DONE", "2026-11-12T09:00:00+07:00"],
  ["Kategori Perguruan Tinggi tersedia", "Semua peserta", ["IN_APP"], 4150, "DONE", "2026-11-12T10:10:00+07:00"],
  ["Lomba poster Hari Guru", "Semua peserta", ["EMAIL", "IN_APP"], 4188, "DONE", "2026-11-18T16:00:00+07:00"],
  ["Tryout daring 30 November", "Desember 2026 · Aktif", ["EMAIL", "IN_APP"], 1964, "DONE", "2026-11-25T08:00:00+07:00"],
  ["Pemenang lomba poster Hari Guru", "Semua peserta", ["IN_APP"], 4210, "DONE", "2026-11-27T10:05:00+07:00"],
  ["Mohon maaf atas gangguan tryout", "Desember 2026 · Aktif", ["EMAIL", "IN_APP"], 1980, "DONE", "2026-11-30T21:00:00+07:00"],
  ["Jadwal ujian 27–29 Desember resmi", "Desember 2026 · Semua", ["EMAIL", "IN_APP"], 3082, "DONE", "2026-12-01T09:05:00+07:00"],
  ["Leaderboard loyalti November", "Semua peserta", ["IN_APP"], 4302, "DONE", "2026-12-02T18:05:00+07:00"],
  ["Merchandise edisi Desember", "Semua peserta", ["EMAIL", "IN_APP"], 4310, "FAILED", "2026-12-03T12:05:00+07:00"],
  ["Batas akhir pembayaran VIP", "Desember 2026 · Menunggu bayar", ["EMAIL", "IN_APP"], 372, "DONE", "2026-12-05T10:05:00+07:00"],
  ["Panduan teknis ujian daring", "Desember 2026 · Aktif", ["EMAIL", "IN_APP"], 2188, "DONE", "2026-12-06T13:05:00+07:00"],
  ["Tips Matematika SD/MI", "Desember 2026 · SD/MI", ["IN_APP"], 742, "DONE", "2026-12-07T15:05:00+07:00"],
  ["Tips Sains SMP/MTs", "Desember 2026 · SMP/MTs", ["IN_APP"], 1018, "DONE", "2026-12-08T15:05:00+07:00"],
  ["Perubahan jadwal Bahasa Inggris SMA/SMK", "Desember 2026 · SMA/SMK", ["EMAIL", "IN_APP"], 1136, "DONE", "2026-12-09T11:05:00+07:00"],
  ["Unggah ulang bukti syarat (ditolak)", "Desember 2026 · Ditinjau", ["EMAIL"], 94, "RUNNING", "2026-12-10T08:40:00+07:00"],
  ["Tryout 20 Desember", "Desember 2026 · Aktif", ["EMAIL", "IN_APP"], 2188, "SCHEDULED", "2026-12-12T08:00:00+07:00"],
  ["Maintenance 14 Desember dini hari", "Semua peserta", ["EMAIL", "IN_APP"], 4386, "SCHEDULED", "2026-12-13T12:00:00+07:00"],
  ["Pengingat H-1 ujian", "Desember 2026 · Aktif", ["EMAIL", "IN_APP"], 2188, "SCHEDULED", "2026-12-26T08:00:00+07:00"],
  ["Ujian hari pertama dimulai 1 jam lagi", "Desember 2026 · Aktif", ["IN_APP"], 2188, "SCHEDULED", "2026-12-27T07:00:00+07:00"],
  ["Survey kepuasan Juli 2026", "Juli 2026 · Semua", ["EMAIL"], 2572, "DONE", "2026-08-20T10:00:00+07:00"],
  ["Promo merchandise Juli (dibatalkan)", "Semua peserta", ["EMAIL"], 3820, "CANCELLED", "2026-07-04T12:00:00+07:00"],
  ["Sertifikat Juli 2026 tersedia", "Juli 2026 · Semua", ["EMAIL", "IN_APP"], 2572, "DONE", "2026-08-15T09:05:00+07:00"],
];

export const broadcasts: Broadcast[] = bSeeds
  .map(([title, audience, channels, recipients, status, at], i): Broadcast => {
    const per = recipients * channels.length;
    const failRate = status === "FAILED" ? 0.18 : channels.includes("EMAIL") ? 0.006 + (i % 4) * 0.004 : 0;
    const failed = status === "DONE" || status === "FAILED" ? Math.round(per * failRate) : status === "RUNNING" ? 2 : 0;
    const sent = status === "DONE" || status === "FAILED" ? per - failed : status === "RUNNING" ? Math.round(per * 0.46) : 0;
    return {
      id: `bc-${pad(i + 1, 3)}`,
      title,
      body: `${title}. Informasi lengkap tersedia di dashboard peserta Aksara Champion.`,
      audienceLabel: audience,
      channels,
      recipients,
      sent,
      failed,
      opened: status === "DONE" || status === "FAILED" ? Math.round(sent * (0.42 + (i % 5) * 0.06)) : 0,
      status,
      scheduledAt: status === "SCHEDULED" ? at : null,
      createdAt: status === "SCHEDULED" ? `2026-12-0${1 + (i % 9)}T14:00:00+07:00` : at,
      createdBy: staff[i % 3],
    };
  })
  .sort((a, b) => ((a.scheduledAt ?? a.createdAt) < (b.scheduledAt ?? b.createdAt) ? 1 : -1));

export type DeliveryStatus = "SENT" | "FAILED" | "QUEUED";
export type Delivery = {
  id: string;
  broadcastId: string | null;
  subject: string;
  recipient: string;
  email: string;
  channel: Channel;
  status: DeliveryStatus;
  attempts: number;
  error: string | null;
  at: string;
};

const recips: [string, string][] = [
  ["Raka Pratama", "raka.01@contoh.id"], ["Ayu Lestari", "ayu.02@contoh.id"], ["Kevin Wijaya", "kevin.03@contoh.id"],
  ["Nadia Putri Ramadhani", "nadia.04@contoh.id"], ["Muhammad Fadhil", "muhammad.05@contoh.id"], ["Siti Nurhaliza", "siti.06@contoh.id"],
  ["Bima Aditya", "bima.07@contoh.id"], ["Clara Natalia", "clara.08@contoh.id"], ["Arif Hidayat", "arif.09@contoh.id"],
  ["Putu Ayu Wulandari", "putu.10@contoh.id"], ["Daffa Ramadhan", "daffa.11@contoh.id"], ["Intan Permatasari", "intan.12@contoh.id"],
  ["Yohanes Lukas", "yohanes.13@contoh.id"], ["Aisyah Zahra", "aisyah.14@contoh.id"], ["Rangga Saputra", "rangga.15@contoh.id"],
  ["Fitriani Lubis", "fitriani.16@contoh.id"], ["Gilang Ramadhan", "gilang.17@contoh.id"], ["Nur Aini", "nur.18@contoh.id"],
  ["Hendra Gunawan", "hendra.19@contoh.id"], ["Larasati Dewi", "larasati.20@contoh.id"],
];

const subjects: [string, string | null][] = [
  ["Pembayaran VIP berhasil (PAID)", null],
  ["Tagihan VIP dibuat", null],
  ["Pendaftaran Anda aktif", null],
  ["Bukti syarat ditolak — unggah ulang", null],
  ["Perubahan jadwal Bahasa Inggris SMA/SMK", "bc-017"],
  ["Panduan teknis ujian daring", "bc-014"],
  ["Merchandise edisi Desember", "bc-012"],
  ["Unggah ulang bukti syarat (ditolak)", "bc-018"],
  ["Verifikasi email Anda", null],
  ["Reset password", null],
];

const errors = [
  "550 Mailbox tidak ditemukan (hard bounce)",
  "421 Batas kirim provider tercapai, dijadwalkan ulang",
  "Kotak masuk penerima penuh (soft bounce)",
  "Timeout koneksi ke SMTP provider",
];

export const deliveries: Delivery[] = Array.from({ length: 56 }, (_, i): Delivery => {
  const [name, email] = recips[(i * 7) % recips.length];
  const [subject, broadcastId] = subjects[i % subjects.length];
  const channel: Channel = i % 3 === 2 ? "IN_APP" : "EMAIL";
  const status: DeliveryStatus =
    channel === "EMAIL" && (i % 6 === 1 || subject.startsWith("Merchandise")) ? "FAILED" : subject.startsWith("Unggah ulang bukti syarat (") && i % 2 === 0 ? "QUEUED" : "SENT";
  const day = 10 - Math.floor(i / 8);
  return {
    id: `dlv-${pad(i + 1, 4)}`,
    broadcastId,
    subject,
    recipient: name,
    email,
    channel,
    status,
    attempts: status === "FAILED" ? 1 + (i % 3) : status === "QUEUED" ? 0 : 1,
    error: status === "FAILED" ? errors[i % errors.length] : null,
    at: `2026-12-${pad(Math.max(day, 3))}T${pad(8 + (i % 12))}:${pad((i * 13) % 60)}:00+07:00`,
  };
});

export type NotifTemplate = {
  id: string;
  name: string;
  trigger: string;
  channels: Channel[];
  subject: string;
  body: string;
  active: boolean;
  transactional: boolean;
  updatedAt: string;
};

export const notifTemplates: NotifTemplate[] = [
  { id: "tpl-01", name: "Verifikasi email", trigger: "Registrasi akun", channels: ["EMAIL"], subject: "Verifikasi email akun Aksara Champion", body: "Halo {{nama}}, klik tautan berikut untuk memverifikasi email Anda: {{tautan}}", active: true, transactional: true, updatedAt: "2026-10-20T10:00:00+07:00" },
  { id: "tpl-02", name: "Reset password", trigger: "Permintaan reset password", channels: ["EMAIL"], subject: "Atur ulang password Anda", body: "Halo {{nama}}, gunakan tautan berikut dalam 60 menit: {{tautan}}", active: true, transactional: true, updatedAt: "2026-10-20T10:05:00+07:00" },
  { id: "tpl-03", name: "Pendaftaran aktif", trigger: "Pendaftaran berstatus ACTIVE", channels: ["EMAIL", "IN_APP"], subject: "Pendaftaran {{event}} Anda aktif", body: "Selamat {{nama}}! Pendaftaran Anda di {{event}} jenjang {{jenjang}} sudah aktif. Ujian dimulai {{tanggal_ujian}}.", active: true, transactional: true, updatedAt: "2026-11-01T08:00:00+07:00" },
  { id: "tpl-04", name: "Bukti syarat ditolak", trigger: "Review syarat Gratis ditolak", channels: ["EMAIL", "IN_APP"], subject: "Bukti syarat perlu diunggah ulang", body: "Halo {{nama}}, bukti syarat Anda untuk {{event}} belum sesuai. Silakan unggah ulang melalui {{tautan}}.", active: true, transactional: true, updatedAt: "2026-11-05T13:00:00+07:00" },
  { id: "tpl-05", name: "Tagihan VIP dibuat", trigger: "Tagihan QRIS dibuat", channels: ["EMAIL", "IN_APP"], subject: "Tagihan VIP Rp35.000 untuk {{event}}", body: "Halo {{nama}}, selesaikan pembayaran VIP Rp35.000 via QRIS dalam 24 jam: {{tautan}}", active: true, transactional: true, updatedAt: "2026-11-01T08:10:00+07:00" },
  { id: "tpl-06", name: "Pembayaran berhasil", trigger: "Pembayaran PAID", channels: ["EMAIL", "IN_APP"], subject: "Pembayaran VIP berhasil", body: "Terima kasih {{nama}}, pembayaran VIP untuk {{event}} sudah kami terima.", active: true, transactional: true, updatedAt: "2026-11-01T08:12:00+07:00" },
  { id: "tpl-07", name: "Pengingat ujian H-1", trigger: "H-1 jadwal ujian", channels: ["EMAIL", "IN_APP"], subject: "Besok ujian {{event}}", body: "Halo {{nama}}, ujian Anda dimulai {{tanggal_ujian}}. Pastikan perangkat dan koneksi siap.", active: true, transactional: true, updatedAt: "2026-12-01T09:00:00+07:00" },
  { id: "tpl-08", name: "Hasil dipublikasikan", trigger: "Ranking dipublikasikan", channels: ["EMAIL", "IN_APP"], subject: "Hasil {{event}} sudah terbit", body: "Halo {{nama}}, hasil dan peringkat Anda sudah dapat dilihat: {{tautan}}", active: false, transactional: true, updatedAt: "2026-12-01T09:05:00+07:00" },
  { id: "tpl-09", name: "Sertifikat tersedia", trigger: "Sertifikat diterbitkan", channels: ["EMAIL", "IN_APP"], subject: "Sertifikat {{event}} siap diunduh", body: "Selamat {{nama}}! Sertifikat Anda sudah tersedia di {{tautan}}", active: false, transactional: true, updatedAt: "2026-12-01T09:06:00+07:00" },
  { id: "tpl-10", name: "Broadcast umum", trigger: "Manual (broadcast)", channels: ["EMAIL", "IN_APP"], subject: "Info terbaru {{event}}", body: "Halo {{nama}}, ada informasi terbaru untuk Anda di dashboard Aksara Champion.", active: true, transactional: false, updatedAt: "2026-11-20T10:00:00+07:00" },
];
