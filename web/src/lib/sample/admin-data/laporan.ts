/**
 * DATA DEMO — laporan & ekspor (UI-ADM-19, FR-16-05, WV-25).
 * Isi CSV dibangkitkan deterministik di klien; belum tersambung API-ADM-07.
 */

import type { IconName } from "@/components/ui/icon";

export type ReportType =
  | "PARTICIPANTS"
  | "REGISTRATIONS"
  | "PAYMENTS"
  | "ATTENDANCE"
  | "RESULTS"
  | "RANKING"
  | "CERTIFICATES"
  | "LOYALTY";

export type ExportFormat = "CSV" | "XLSX";
export type JobStatus = "QUEUED" | "RUNNING" | "DONE" | "FAILED" | "EXPIRED" | "CANCELLED";

export type ReportDef = {
  type: ReportType;
  label: string;
  desc: string;
  icon: IconName;
  pii: boolean;
};

export const REPORTS: ReportDef[] = [
  { type: "PARTICIPANTS", label: "Peserta", desc: "Data akun & profil peserta: jenjang, sekolah, kota.", icon: "user", pii: true },
  { type: "REGISTRATIONS", label: "Pendaftaran", desc: "Gratis/VIP, mapel dipilih, status tinjauan persyaratan.", icon: "clipboard", pii: true },
  { type: "PAYMENTS", label: "Pembayaran & keuangan", desc: "Tagihan QRIS VIP Rp35.000, status, rekonsiliasi.", icon: "card", pii: false },
  { type: "ATTENDANCE", label: "Kehadiran ujian", desc: "Sesi per mapel: mulai, kumpul, durasi, perangkat.", icon: "clock", pii: false },
  { type: "RESULTS", label: "Hasil ujian", desc: "Skor per mapel (maks. 102), benar/salah/kosong.", icon: "star", pii: false },
  { type: "RANKING", label: "Ranking", desc: "Peringkat per jenjang-mapel; fallback spreadsheet H+1.", icon: "medal", pii: false },
  { type: "CERTIFICATES", label: "Sertifikat", desc: "Nomor sertifikat, jenis, status terbit/dicabut.", icon: "book", pii: false },
  { type: "LOYALTY", label: "Loyalti", desc: "Mutasi poin, saldo, dan penukaran hadiah.", icon: "bag", pii: false },
];

export const REPORT_LABEL = Object.fromEntries(REPORTS.map((r) => [r.type, r.label])) as Record<ReportType, string>;

export const EVENTS = [
  { id: "EVT-2612", label: "Aksara Champion Desember 2026", ranked: false },
  { id: "EVT-2610", label: "Aksara Champion Oktober 2026", ranked: true },
  { id: "EVT-2608", label: "Aksara Champion Agustus 2026", ranked: true },
];
export const EVENT_LABEL = Object.fromEntries(EVENTS.map((e) => [e.id, e.label])) as Record<string, string>;

export const LEVELS = ["SD/MI", "SMP/MTs", "SMA/SMK", "Perguruan Tinggi"];

export type ExportJob = {
  id: string;
  type: ReportType;
  format: ExportFormat;
  eventId: string;
  level: string; // "" = semua jenjang
  from: string; // YYYY-MM-DD
  to: string;
  status: JobStatus;
  rows: number;
  sizeKb: number;
  requestedBy: string;
  createdAt: string;
  finishedAt: string | null;
  expiresAt: string | null;
  error?: string;
};

type JobSeed = [ReportType, ExportFormat, string, string, JobStatus, number, string, string, string | null];

// [tipe, format, event, jenjang, status, baris, peminta, dibuat, selesai]
const jobSeeds: JobSeed[] = [
  ["REGISTRATIONS", "XLSX", "EVT-2612", "", "RUNNING", 0, "Rizky Firmansyah", "2026-12-10T09:24:00+07:00", null],
  ["PAYMENTS", "CSV", "EVT-2612", "", "QUEUED", 0, "Siti Rahmawati", "2026-12-10T09:26:00+07:00", null],
  ["PARTICIPANTS", "CSV", "EVT-2612", "SMA/SMK", "DONE", 1842, "Artha Pratama", "2026-12-10T08:15:00+07:00", "2026-12-10T08:16:10+07:00"],
  ["PAYMENTS", "XLSX", "EVT-2612", "", "DONE", 2315, "Siti Rahmawati", "2026-12-10T07:30:00+07:00", "2026-12-10T07:31:42+07:00"],
  ["RANKING", "XLSX", "EVT-2612", "", "FAILED", 0, "Fajar Nugroho", "2026-12-09T20:05:00+07:00", "2026-12-09T20:05:08+07:00"],
  ["REGISTRATIONS", "CSV", "EVT-2612", "SMP/MTs", "DONE", 1376, "Rizky Firmansyah", "2026-12-09T16:40:00+07:00", "2026-12-09T16:41:05+07:00"],
  ["LOYALTY", "CSV", "EVT-2610", "", "DONE", 3920, "Maya Anggraini", "2026-12-09T13:10:00+07:00", "2026-12-09T13:12:30+07:00"],
  ["CERTIFICATES", "XLSX", "EVT-2610", "", "DONE", 4108, "Fajar Nugroho", "2026-12-09T10:02:00+07:00", "2026-12-09T10:04:51+07:00"],
  ["ATTENDANCE", "CSV", "EVT-2610", "SD/MI", "EXPIRED", 1203, "Bagus Prasetyo", "2026-12-07T15:22:00+07:00", "2026-12-07T15:23:01+07:00"],
  ["RESULTS", "XLSX", "EVT-2610", "", "EXPIRED", 9870, "Artha Pratama", "2026-12-06T09:00:00+07:00", "2026-12-06T09:06:45+07:00"],
  ["RANKING", "XLSX", "EVT-2610", "Perguruan Tinggi", "EXPIRED", 642, "Nadia Kusumawardani", "2026-12-05T11:30:00+07:00", "2026-12-05T11:31:12+07:00"],
  ["PAYMENTS", "CSV", "EVT-2610", "", "FAILED", 0, "Yusuf Hidayat", "2026-12-04T19:40:00+07:00", "2026-12-04T19:45:00+07:00"],
  ["PARTICIPANTS", "XLSX", "EVT-2610", "", "EXPIRED", 4870, "Artha Pratama", "2026-12-03T08:50:00+07:00", "2026-12-03T08:53:20+07:00"],
  ["REGISTRATIONS", "CSV", "EVT-2610", "SMA/SMK", "EXPIRED", 2011, "Rizky Firmansyah", "2026-12-02T14:12:00+07:00", "2026-12-02T14:13:09+07:00"],
  ["CERTIFICATES", "CSV", "EVT-2608", "", "EXPIRED", 3540, "Fajar Nugroho", "2026-11-28T10:00:00+07:00", "2026-11-28T10:02:40+07:00"],
  ["RESULTS", "CSV", "EVT-2608", "SMP/MTs", "EXPIRED", 2205, "Nadia Kusumawardani", "2026-11-25T09:30:00+07:00", "2026-11-25T09:32:02+07:00"],
  ["LOYALTY", "XLSX", "EVT-2608", "", "EXPIRED", 3011, "Maya Anggraini", "2026-11-21T16:05:00+07:00", "2026-11-21T16:07:15+07:00"],
  ["ATTENDANCE", "XLSX", "EVT-2608", "", "EXPIRED", 8720, "Bagus Prasetyo", "2026-11-18T08:00:00+07:00", "2026-11-18T08:05:33+07:00"],
  ["RANKING", "CSV", "EVT-2608", "SD/MI", "EXPIRED", 1150, "Artha Pratama", "2026-11-15T13:45:00+07:00", "2026-11-15T13:46:02+07:00"],
  ["PAYMENTS", "XLSX", "EVT-2608", "", "EXPIRED", 1987, "Siti Rahmawati", "2026-11-12T10:20:00+07:00", "2026-11-12T10:21:40+07:00"],
  ["PARTICIPANTS", "CSV", "EVT-2608", "", "EXPIRED", 4012, "Rizky Firmansyah", "2026-11-08T09:10:00+07:00", "2026-11-08T09:12:30+07:00"],
  ["REGISTRATIONS", "XLSX", "EVT-2608", "", "EXPIRED", 4377, "Rizky Firmansyah", "2026-11-05T15:00:00+07:00", "2026-11-05T15:02:12+07:00"],
  ["CERTIFICATES", "XLSX", "EVT-2608", "SMA/SMK", "EXPIRED", 1460, "Putri Ayuningtyas", "2026-11-02T11:00:00+07:00", "2026-11-02T11:01:10+07:00"],
  ["RESULTS", "XLSX", "EVT-2608", "", "EXPIRED", 8805, "Artha Pratama", "2026-10-30T08:30:00+07:00", "2026-10-30T08:36:50+07:00"],
  ["LOYALTY", "CSV", "EVT-2608", "", "EXPIRED", 2790, "Maya Anggraini", "2026-10-27T17:00:00+07:00", "2026-10-27T17:01:44+07:00"],
];

const periodFor: Record<string, [string, string]> = {
  "EVT-2612": ["2026-11-01", "2026-12-31"],
  "EVT-2610": ["2026-09-01", "2026-10-31"],
  "EVT-2608": ["2026-07-01", "2026-08-31"],
};

/** Tautan unduh berlaku 24 jam (signed URL). */
export const LINK_TTL_HOURS = 24;

function addHours(iso: string, h: number) {
  const ms = Date.parse(iso) + h * 3600_000;
  return new Date(ms + 7 * 3600_000).toISOString().slice(0, 19) + "+07:00";
}

export const exportJobs: ExportJob[] = jobSeeds.map(([type, format, eventId, level, status, rows, requestedBy, createdAt, finishedAt], i) => ({
  id: `EXP-${String(260 - i).padStart(4, "0")}`,
  type,
  format,
  eventId,
  level,
  from: periodFor[eventId][0],
  to: periodFor[eventId][1],
  status,
  rows,
  sizeKb: rows ? Math.round(rows * (format === "XLSX" ? 0.09 : 0.14) * 10) / 10 : 0,
  requestedBy,
  createdAt,
  finishedAt,
  expiresAt: finishedAt && (status === "DONE" || status === "EXPIRED") ? addHours(finishedAt, LINK_TTL_HOURS) : null,
  error:
    status === "FAILED"
      ? type === "RANKING"
        ? "Ranking belum dihitung untuk event ini (ujian 27–29 Des 2026)."
        : "Waktu proses habis: data melebihi batas 50.000 baris. Persempit filter lalu ulangi."
      : undefined,
}));

/* ------------------------------------------------------------------ */
/* Pembangkit isi laporan (untuk unduhan CSV & pratinjau)             */
/* ------------------------------------------------------------------ */

const firstNames = [
  "Aulia", "Bima", "Citra", "Daffa", "Elvira", "Farhan", "Gita", "Hafiz", "Intan", "Jonathan", "Kirana", "Luthfi",
  "Muhammad Rafi", "Nabila", "Oktaviani", "Pandu", "Qonita", "Raka", "Salsabila", "Tiara", "Umar", "Vania", "Wahyu",
  "Yasmin", "Zahra", "Ni Putu Ayu", "I Made", "Rahmat", "Anisa", "Kevin",
];
const lastNames = [
  "Rahma", "Nugraha", "Lestari", "Alfarizi", "Situmorang", "Akbar", "Puspitasari", "Ramadhan", "Nuraini", "Wibisono",
  "Salsabila", "Hakim", "Siregar", "Putri", "Hutapea", "Wicaksono", "Azzahra", "Pratama", "Maharani", "Saputra",
];
const schools: [string, string, string][] = [
  ["SDN 1 Menteng", "Jakarta Pusat", "SD/MI"],
  ["MIN 2 Kota Malang", "Malang", "SD/MI"],
  ["SD Muhammadiyah 4 Surabaya", "Surabaya", "SD/MI"],
  ["SD Katolik Santo Yoseph", "Denpasar", "SD/MI"],
  ["SDIT Al-Fityan", "Medan", "SD/MI"],
  ["SMPN 5 Yogyakarta", "Yogyakarta", "SMP/MTs"],
  ["MTsN 1 Makassar", "Makassar", "SMP/MTs"],
  ["SMP Labschool Kebayoran", "Jakarta Selatan", "SMP/MTs"],
  ["SMPN 1 Padang", "Padang", "SMP/MTs"],
  ["SMP Kristen Petra 1", "Surabaya", "SMP/MTs"],
  ["SMAN 8 Jakarta", "Jakarta Selatan", "SMA/SMK"],
  ["SMAN 3 Bandung", "Bandung", "SMA/SMK"],
  ["SMA Taruna Nusantara", "Magelang", "SMA/SMK"],
  ["SMKN 1 Balikpapan", "Balikpapan", "SMA/SMK"],
  ["SMAN 1 Pontianak", "Pontianak", "SMA/SMK"],
  ["MAN Insan Cendekia Gorontalo", "Gorontalo", "SMA/SMK"],
  ["SMAN 2 Kupang", "Kupang", "SMA/SMK"],
  ["SMKN 2 Jayapura", "Jayapura", "SMA/SMK"],
  ["Universitas Gadjah Mada", "Sleman", "Perguruan Tinggi"],
  ["Institut Teknologi Bandung", "Bandung", "Perguruan Tinggi"],
  ["Universitas Hasanuddin", "Makassar", "Perguruan Tinggi"],
  ["Universitas Airlangga", "Surabaya", "Perguruan Tinggi"],
  ["Universitas Sumatera Utara", "Medan", "Perguruan Tinggi"],
  ["Universitas Udayana", "Denpasar", "Perguruan Tinggi"],
];
const subjectsBy: Record<string, string[]> = {
  "SD/MI": ["Matematika", "IPA", "Bahasa Indonesia", "Bahasa Inggris", "IPS", "Penalaran"],
  "SMP/MTs": ["Matematika", "IPA", "Bahasa Indonesia", "Bahasa Inggris", "IPS", "Penalaran"],
  "SMA/SMK": ["Matematika", "Fisika", "Kimia", "Biologi", "Ekonomi", "Geografi", "Sejarah", "Bahasa Inggris", "Bahasa Indonesia", "Penalaran"],
  "Perguruan Tinggi": ["Matematika", "Statistika", "Ekonomi", "Akuntansi", "Bahasa Inggris", "Penalaran"],
};

export type ReportTable = { headers: string[]; rows: (string | number)[][] };

/** Bangkitkan isi laporan (maks. 60 baris demo). */
export function buildReport(type: ReportType, eventId: string, level: string): ReportTable {
  const evLabel = EVENT_LABEL[eventId] ?? eventId;
  const evCode = eventId.replace("EVT-", "");
  const people = Array.from({ length: 60 }, (_, i) => {
    const pool = level ? schools.filter((s) => s[2] === level) : schools;
    const [school, city, lv] = pool[(i * 5) % pool.length];
    const name = `${firstNames[(i * 7) % firstNames.length]} ${lastNames[(i * 3) % lastNames.length]}`;
    const vip = i % 3 !== 1;
    const subj = subjectsBy[lv];
    return {
      i,
      no: `AC${evCode}-${String(10001 + i * 17)}`,
      name,
      email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}${i}@mail.id`,
      school,
      city,
      lv,
      vip,
      subjects: subj.slice(i % 3, (i % 3) + 2 + (i % 4)).slice(0, 5),
    };
  });
  const day = (i: number) => `2026-12-${String(27 + (i % 3))}`;
  switch (type) {
    case "PARTICIPANTS":
      return {
        headers: ["No. Peserta", "Nama", "Email", "Jenjang", "Sekolah/Kampus", "Kota", "Terdaftar"],
        rows: people.map((p) => [p.no, p.name, p.email, p.lv, p.school, p.city, `2026-11-${String(1 + (p.i % 28)).padStart(2, "0")}`]),
      };
    case "REGISTRATIONS":
      return {
        headers: ["No. Pendaftaran", "Nama", "Event", "Jenjang", "Jenis", "Mapel", "Jumlah Mapel", "Status"],
        rows: people.map((p) => [
          `REG-${evCode}-${String(1040 + p.i * 7).padStart(5, "0")}`,
          p.name,
          evLabel,
          p.lv,
          p.vip ? "VIP" : "Gratis",
          p.subjects.join("; "),
          p.subjects.length,
          p.vip ? (p.i % 7 === 0 ? "AWAITING_PAYMENT" : "ACTIVE") : p.i % 5 === 0 ? "PENDING_REVIEW" : "ACTIVE",
        ]),
      };
    case "PAYMENTS":
      return {
        headers: ["ID Pembayaran", "Nama", "Metode", "Nominal (Rp)", "Status", "Ref. Provider", "Waktu Bayar"],
        rows: people
          .filter((p) => p.vip)
          .map((p) => {
            const st = p.i % 11 === 0 ? "EXPIRED" : p.i % 7 === 0 ? "PENDING" : p.i % 23 === 0 ? "ANOMALY" : "PAID";
            return [
              `PAY-QR-${evCode}${3301 + p.i * 3}`,
              p.name,
              "QRIS by Dana",
              30000,
              st,
              st === "PAID" ? `DANA${88120 + p.i}` : "",
              st === "PAID" ? `2026-12-${String(1 + (p.i % 9)).padStart(2, "0")} ${String(8 + (p.i % 12)).padStart(2, "0")}:${String((p.i * 7) % 60).padStart(2, "0")}` : "",
            ];
          }),
      };
    case "ATTENDANCE":
      return {
        headers: ["No. Peserta", "Nama", "Mapel", "Tanggal", "Mulai", "Kumpul", "Durasi (menit)", "Status"],
        rows: people.map((p) => {
          const dur = p.subjects[0] === "Penalaran" ? 60 + (p.i % 30) : 70 + ((p.i * 9) % 50);
          const startMin = 8 * 60 + (p.i % 20);
          const end = startMin + dur;
          const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
          const absent = p.i % 13 === 0;
          return [p.no, p.name, p.subjects[0], day(p.i), absent ? "" : hm(startMin), absent ? "" : hm(end), absent ? 0 : dur, absent ? "NOT_STARTED" : "SUBMITTED"];
        }),
      };
    case "RESULTS":
      return {
        headers: ["No. Peserta", "Nama", "Jenjang", "Mapel", "Benar", "Salah", "Kosong", "Skor (maks. 102)"],
        rows: people.map((p) => {
          const benar = 10 + ((p.i * 7) % 21);
          const kosong = p.i % 4;
          const salah = 30 - benar - kosong;
          const skor = Math.min(102, Math.round(benar * 3.4));
          return [p.no, p.name, p.lv, p.subjects[0], benar, Math.max(0, salah), kosong, skor];
        }),
      };
    case "RANKING": {
      const scored = people
        .map((p) => ({ p, skor: Math.min(102, Math.round((10 + ((p.i * 7) % 21)) * 3.4)), dur: 70 + ((p.i * 9) % 50) }))
        .sort((a, b) => b.skor - a.skor || a.dur - b.dur);
      return {
        headers: ["Peringkat", "No. Peserta", "Nama", "Sekolah/Kampus", "Jenjang", "Mapel", "Skor", "Durasi (menit)"],
        rows: scored.map((s, r) => [r + 1, s.p.no, s.p.name, s.p.school, s.p.lv, s.p.subjects[0], s.skor, s.dur]),
      };
    }
    case "CERTIFICATES":
      return {
        headers: ["No. Sertifikat", "Nama", "Jenis", "Mapel", "Status", "Diterbitkan"],
        rows: people.map((p) => [
          `AC-${evCode}-${String(2210 + p.i).padStart(6, "0")}`,
          p.name,
          p.i % 9 === 0 ? "Juara" : "Partisipasi",
          p.subjects[0],
          p.i === 17 ? "REVOKED" : "ISSUED",
          "2026-12-31",
        ]),
      };
    case "LOYALTY":
      return {
        headers: ["No. Peserta", "Nama", "Poin Masuk", "Poin Keluar", "Saldo", "Penukaran Terakhir"],
        rows: people.map((p) => {
          const masuk = 50 + ((p.i * 37) % 400);
          const keluar = p.i % 4 === 0 ? Math.min(masuk, 150) : 0;
          return [p.no, p.name, masuk, keluar, masuk - keluar, keluar ? "Tumbler Aksara" : ""];
        }),
      };
  }
}

/** CSV (UTF-8 BOM, pemisah koma) dari tabel laporan. */
export function toCsv(t: ReportTable) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  return "﻿" + [t.headers.map(esc).join(","), ...t.rows.map((r) => r.map(esc).join(","))].join("\n");
}
