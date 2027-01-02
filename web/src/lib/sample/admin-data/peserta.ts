// DATA CONTOH panel admin — Peserta (UI-ADM-02), Pendaftaran (UI-ADM-07),
// dan Pembayaran (UI-ADM-08). Satu dataset dipakai ketiga halaman agar peserta,
// pendaftaran, dan tagihan saling cocok. Deterministik: tanpa Math.random/Date.now.
// Akan diganti data dari API-ADM-02/03, API-REG-07/08, API-PAY-04/05/06.

import { subjectsByLevel, subjectDuration, type LevelKey } from "@/lib/sample/event";

export type { LevelKey };

/** "Sekarang" versi demo (dashboard admin dilihat pada tanggal ini). */
export const NOW_ISO = "2026-12-10T14:00:00+07:00";

export const EVENT = {
  id: "EVT-2612",
  name: "Aksara Champion Desember 2026",
  vipPrice: 30000,
  maxSubjects: 5,
  registrationClose: "2026-12-20T23:59:00+07:00",
  examDays: "27–29 Des 2026",
  paymentBaseUrl: "https://aksarachampions.com/pembayaran",
};

export const levelLabel: Record<LevelKey, string> = {
  SD: "SD/MI",
  SMP: "SMP/MTs",
  SMA: "SMA/SMK",
  PT: "Perguruan Tinggi",
};

export const levelOptions = (Object.keys(levelLabel) as LevelKey[]).map((k) => ({ value: k, label: levelLabel[k] }));

/* ------------------------------------------------------------------ */
/* Tipe                                                               */
/* ------------------------------------------------------------------ */

export type AccountStatus = "ACTIVE" | "INACTIVE";

export type StatusLog = { at: string; status: string; by: string; note?: string };

export type Participant = {
  id: string;
  name: string;
  email: string;
  whatsapp: string;
  school: string;
  city: string;
  province: string;
  level: LevelKey;
  gender: "L" | "P";
  status: AccountStatus;
  registeredAt: string;
  lastLoginAt: string;
  emailVerified: boolean;
  statusLog: StatusLog[];
};

export type RegType = "FREE" | "VIP";
export type RegStatus = "DRAFT" | "PENDING_REVIEW" | "AWAITING_PAYMENT" | "ACTIVE" | "REJECTED" | "CANCELLED";

export type RequirementType = "CHECKBOX" | "FILE_UPLOAD" | "URL" | "TEXT";

export type RequirementDef = {
  id: string;
  title: string;
  description: string;
  type: RequirementType;
  required: boolean;
  /** FILE_UPLOAD: jumlah bukti minimal (mis. share ke 3 grup). */
  minFiles?: number;
};

export type RequirementSubmission = {
  reqId: string;
  /** Nama berkas, URL, teks, atau "true" untuk checkbox. Kosong = belum diisi. */
  value: string;
  /** Semua berkas bukti bila lebih dari satu (value = berkas pertama). */
  files?: string[];
  submittedAt?: string;
  /** Simulasi galat "Berkas tidak dapat dimuat". */
  broken?: boolean;
};

export type Registration = {
  id: string;
  participantId: string;
  type: RegType;
  subjects: string[];
  status: RegStatus;
  createdAt: string;
  submittedAt?: string;
  decidedAt?: string;
  decidedBy?: string;
  rejectReason?: string;
  submissions: RequirementSubmission[];
  /** Simulasi konflik: sudah direview staf lain di sesi berbeda. */
  conflictReviewer?: string;
  history: StatusLog[];
};

export type PayStatus = "PENDING" | "PROCESSING" | "PAID" | "FAILED" | "EXPIRED" | "CANCELLED";
export type VerifyMethod = "WEBHOOK" | "INQUIRY" | "MANUAL" | "-";
export type AnomalyKind = "AMOUNT_MISMATCH" | "PAID_AFTER_EXPIRED";

export type WebhookLog = {
  id: string;
  at: string;
  event: string;
  signature: "VALID" | "INVALID";
  httpStatus: number;
  result: string;
  payload: string;
};

export type Payment = {
  id: string;
  reference: string;
  invoice: string;
  providerRef?: string;
  registrationId: string;
  participantId: string;
  amount: number;
  receivedAmount?: number;
  status: PayStatus;
  method: VerifyMethod;
  createdAt: string;
  expiresAt: string;
  paidAt?: string;
  anomaly?: { kind: AnomalyKind; detail: string; resolved?: boolean };
  history: StatusLog[];
  webhooks: WebhookLog[];
  manual?: { reference: string; evidence: string; note: string; by: string; at: string };
};

export type ExamSession = {
  subject: string;
  date: string;
  window: string;
  durationMinutes: number;
  questions: number;
  status: "NOT_STARTED";
};

export type PointEntry = { at: string; label: string; points: number };

/* ------------------------------------------------------------------ */
/* Syarat pendaftaran Gratis (DEC-09 masih TBD — isi contoh)          */
/* ------------------------------------------------------------------ */

export const freeRequirements: RequirementDef[] = [
  {
    id: "REQ-1",
    title: "Upload twibbon",
    description: "Tangkapan layar postingan twibbon Aksara Champion di Instagram peserta.",
    type: "FILE_UPLOAD",
    required: true,
  },
  {
    id: "REQ-2",
    title: "Follow Instagram @aksarachampion",
    description: "Tangkapan layar profil Instagram resmi yang sudah di-follow.",
    type: "FILE_UPLOAD",
    required: true,
  },
  {
    id: "REQ-3",
    title: "Komentar & tag teman di postingan",
    description: "Tangkapan layar komentar di postingan resmi yang menandai teman.",
    type: "FILE_UPLOAD",
    required: true,
  },
  {
    id: "REQ-4",
    title: "Share ke minimal 3 grup",
    description: "1 tangkapan layar per grup (WhatsApp/Telegram/dll.), minimal 3.",
    type: "FILE_UPLOAD",
    required: true,
    minFiles: 3,
  },
  {
    id: "REQ-5",
    title: "Upload Instagram Story",
    description: "Tangkapan layar story yang memuat poster/twibbon.",
    type: "FILE_UPLOAD",
    required: true,
  },
];

/* ------------------------------------------------------------------ */
/* Peserta                                                            */
/* ------------------------------------------------------------------ */

type Raw = [name: string, gender: "L" | "P", school: string, city: string, province: string, level: LevelKey];

const raw: Raw[] = [
  ["Aisyah Putri Ramadhani", "P", "SMA Negeri 3 Bandung", "Bandung", "Jawa Barat", "SMA"],
  ["Muhammad Rizky Pratama", "L", "SMP Negeri 1 Yogyakarta", "Yogyakarta", "DI Yogyakarta", "SMP"],
  ["Nayla Azzahra", "P", "SD Negeri 060843 Medan", "Medan", "Sumatera Utara", "SD"],
  ["Fadhil Akbar Siregar", "L", "SMA Negeri 1 Medan", "Medan", "Sumatera Utara", "SMA"],
  ["Keisha Amanda Wijaya", "P", "SMA Kristen Petra 1", "Surabaya", "Jawa Timur", "SMA"],
  ["Daffa Arkan Nugroho", "L", "MTs Negeri 2 Semarang", "Semarang", "Jawa Tengah", "SMP"],
  ["Zahra Khairunnisa", "P", "Universitas Hasanuddin", "Makassar", "Sulawesi Selatan", "PT"],
  ["I Gede Bagus Mahendra", "L", "SMA Negeri 4 Denpasar", "Denpasar", "Bali", "SMA"],
  ["Alya Safitri", "P", "MI Muhammadiyah 1 Malang", "Malang", "Jawa Timur", "SD"],
  ["Rafi Ahmad Hidayat", "L", "SMK Negeri 2 Pekanbaru", "Pekanbaru", "Riau", "SMA"],
  ["Salsabila Nur Fadilah", "P", "SMP Negeri 8 Palembang", "Palembang", "Sumatera Selatan", "SMP"],
  ["Bima Satria Wicaksono", "L", "Universitas Gadjah Mada", "Sleman", "DI Yogyakarta", "PT"],
  ["Citra Lestari Manurung", "P", "SMA Negeri 2 Balige", "Toba", "Sumatera Utara", "SMA"],
  ["Arkana Putra Halim", "L", "SD Islam Al-Azhar 1", "Jakarta Selatan", "DKI Jakarta", "SD"],
  ["Nabila Hasna Aulia", "P", "SMP Islam Terpadu Nurul Fikri", "Depok", "Jawa Barat", "SMP"],
  ["Yohanes Kristian Lado", "L", "SMA Katolik Giovanni", "Kupang", "Nusa Tenggara Timur", "SMA"],
  ["Putri Ayu Maharani", "P", "Universitas Airlangga", "Surabaya", "Jawa Timur", "PT"],
  ["Hafiz Maulana Yusuf", "L", "MAN 1 Banda Aceh", "Banda Aceh", "Aceh", "SMA"],
  ["Kirana Dewi Anjani", "P", "SD Negeri Kepuharjo", "Sleman", "DI Yogyakarta", "SD"],
  ["Rangga Aditya Saputra", "L", "SMP Negeri 3 Pontianak", "Pontianak", "Kalimantan Barat", "SMP"],
  ["Anindya Kusuma Wardhani", "P", "SMA Negeri 1 Surakarta", "Surakarta", "Jawa Tengah", "SMA"],
  ["Farrel Dzaky Ramadhan", "L", "Institut Teknologi Bandung", "Bandung", "Jawa Barat", "PT"],
  ["Laila Rahmawati", "P", "SMP Negeri 2 Mataram", "Mataram", "Nusa Tenggara Barat", "SMP"],
  ["Gilang Permana Sitompul", "L", "SMA Negeri 1 Pematangsiantar", "Pematangsiantar", "Sumatera Utara", "SMA"],
  ["Shafa Kamila Zahira", "P", "SD Muhammadiyah Sapen", "Yogyakarta", "DI Yogyakarta", "SD"],
  ["Kevin Wiranata Tanoto", "L", "SMA Santo Yosef", "Pangkalpinang", "Kepulauan Bangka Belitung", "SMA"],
  ["Dinda Maharani Putri", "P", "Universitas Brawijaya", "Malang", "Jawa Timur", "PT"],
  ["Rizal Fahmi Lubis", "L", "SMP Negeri 1 Padang", "Padang", "Sumatera Barat", "SMP"],
  ["Tiara Anggraini", "P", "SMA Negeri 5 Samarinda", "Samarinda", "Kalimantan Timur", "SMA"],
  ["Andi Muhammad Fajar", "L", "SD Inpres Bontoala", "Makassar", "Sulawesi Selatan", "SD"],
  ["Maria Fransiska Sinaga", "P", "SMA Negeri 1 Jayapura", "Jayapura", "Papua", "SMA"],
  ["Naufal Hakim Abdullah", "L", "MTs Negeri 1 Banjarmasin", "Banjarmasin", "Kalimantan Selatan", "SMP"],
  ["Syifa Aulia Rahman", "P", "Universitas Indonesia", "Depok", "Jawa Barat", "PT"],
  ["Ilham Rasyid Pohan", "L", "SMK Telkom Malang", "Malang", "Jawa Timur", "SMA"],
  ["Fitri Handayani", "P", "SD Negeri 2 Kendari", "Kendari", "Sulawesi Tenggara", "SD"],
  ["Ahmad Zaki Firdaus", "L", "SMP Negeri 5 Bandar Lampung", "Bandar Lampung", "Lampung", "SMP"],
  ["Ni Komang Ayu Lestari", "P", "SMA Negeri 1 Singaraja", "Buleleng", "Bali", "SMA"],
  ["Rendi Kurniawan", "L", "Universitas Diponegoro", "Semarang", "Jawa Tengah", "PT"],
  ["Hanifah Zulfa Azizah", "P", "SMP Negeri 1 Tasikmalaya", "Tasikmalaya", "Jawa Barat", "SMP"],
  ["Michael Johannes Rumbewas", "L", "SMA Negeri 1 Manokwari", "Manokwari", "Papua Barat", "SMA"],
  ["Rania Salsabila", "P", "SD Negeri Cempaka Putih 01", "Jakarta Pusat", "DKI Jakarta", "SD"],
  ["Dimas Arya Pamungkas", "L", "SMA Negeri 8 Jakarta", "Jakarta Selatan", "DKI Jakarta", "SMA"],
  ["Aulia Nurul Hikmah", "P", "MTs Negeri 1 Gorontalo", "Gorontalo", "Gorontalo", "SMP"],
  ["Yusuf Habibie Lamato", "L", "Universitas Sam Ratulangi", "Manado", "Sulawesi Utara", "PT"],
  ["Cahaya Putri Nasution", "P", "SMA Negeri 2 Jambi", "Jambi", "Jambi", "SMA"],
  ["Ardiansyah Saputra", "L", "SD Negeri 12 Palu", "Palu", "Sulawesi Tengah", "SD"],
  ["Vania Angelica Tan", "P", "SMP Kristen Kalam Kudus", "Batam", "Kepulauan Riau", "SMP"],
  ["Fauzan Ridho Pangestu", "L", "SMA Negeri 1 Bengkulu", "Bengkulu", "Bengkulu", "SMA"],
  ["Intan Permatasari", "P", "Universitas Lambung Mangkurat", "Banjarmasin", "Kalimantan Selatan", "PT"],
  ["Bayu Setiawan Harahap", "L", "SMK Negeri 1 Serang", "Serang", "Banten", "SMA"],
];

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
/** ISO WIB. month 11 = Nov, 12 = Des. */
const at = (month: number, day: number, h: number, m: number) =>
  `2026-${pad(month)}-${pad(day)}T${pad(h)}:${pad(m)}:00+07:00`;
/** Tambah menit ke ISO WIB (deterministik, aman SSR). */
export function addMinutes(iso: string, minutes: number) {
  const t = new Date(iso).getTime() + minutes * 60000;
  const d = new Date(t + 7 * 3600000); // geser ke WIB lalu baca sebagai UTC
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(
    d.getUTCMinutes(),
  )}:00+07:00`;
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join(".");

const mailHosts = ["gmail.com", "gmail.com", "yahoo.co.id", "gmail.com", "outlook.com"];

/** Tanggal daftar akun: 1 Nov – 10 Des 2026. */
function joinedAt(i: number) {
  const dayIdx = (i * 7) % 40; // 0..39
  const month = dayIdx < 30 ? 11 : 12;
  const day = dayIdx < 30 ? dayIdx + 1 : dayIdx - 29;
  return at(month, day, 7 + ((i * 5) % 14), (i * 13) % 60);
}

export const participants: Participant[] = raw.map(([name, gender, school, city, province, level], i) => {
  const registeredAt = joinedAt(i);
  const inactive = i === 23 || i === 38;
  return {
    id: `PST-${pad(i + 1, 4)}`,
    name,
    gender,
    email: `${slug(name)}${i % 3 === 0 ? pad((i * 7) % 100) : ""}@${mailHosts[i % mailHosts.length]}`,
    whatsapp: `+62 8${1 + (i % 9)}${(i * 7) % 10}-${pad((i * 523 + 1201) % 10000, 4)}-${pad((i * 919 + 3407) % 10000, 4)}`,
    school,
    city,
    province,
    level,
    status: inactive ? "INACTIVE" : "ACTIVE",
    registeredAt,
    lastLoginAt: addMinutes(registeredAt, 60 * 24 * (1 + (i % 6)) + i * 11),
    emailVerified: i % 13 !== 6,
    statusLog: inactive
      ? [
          { at: registeredAt, status: "ACTIVE", by: "Sistem", note: "Akun dibuat & email terverifikasi" },
          {
            at: at(12, 6 + (i % 3), 10, 15),
            status: "INACTIVE",
            by: "Rina Kusuma (Panitia)",
            note: i === 23 ? "Terindikasi akun ganda dengan PST-0004" : "Permintaan peserta melalui WhatsApp",
          },
        ]
      : [{ at: registeredAt, status: "ACTIVE", by: "Sistem", note: "Akun dibuat & email terverifikasi" }],
  };
});

/* ------------------------------------------------------------------ */
/* Pendaftaran & pembayaran                                           */
/* ------------------------------------------------------------------ */

const reviewers = ["Rina Kusuma (Panitia)", "Hendra Wijaya (Panitia)", "Dewi Lestari (Panitia)"];

const freeCycle: RegStatus[] = [
  "PENDING_REVIEW",
  "ACTIVE",
  "PENDING_REVIEW",
  "REJECTED",
  "ACTIVE",
  "PENDING_REVIEW",
  "DRAFT",
  "PENDING_REVIEW",
  "ACTIVE",
  "CANCELLED",
];

const payCycle: PayStatus[] = ["PAID", "PAID", "PENDING", "PAID", "EXPIRED", "PROCESSING", "PAID", "FAILED", "PAID", "PAID", "CANCELLED", "PAID"];

const rejectReasons = [
  "Tangkapan layar tidak menunjukkan akun @aksarachampion sudah diikuti.",
  "Bukti berbagi poster hanya ke 1 grup, syarat minimal 3 grup.",
  "Tautan unggahan tidak dapat diakses (akun privat).",
];

function pickSubjects(level: LevelKey, i: number): string[] {
  const list = subjectsByLevel[level];
  const count = 1 + ((i * 3) % 5); // 1..5 (maks 5, WV-10)
  const out: string[] = [];
  for (let k = 0; out.length < count && k < list.length * 2; k++) {
    const s = list[(i + k * 3) % list.length];
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

function submissionsFor(p: Participant, i: number, status: RegStatus, submittedAt: string): RequirementSubmission[] {
  const handle = slug(p.name).replace(".", "_");
  const partial = status === "DRAFT";
  const one = (reqId: string, file: string) => ({
    reqId,
    value: partial ? "" : file,
    submittedAt: partial ? undefined : submittedAt,
  });
  const groups = [1, 2, 3].map((n) => `ss-share-grup-${n}-${handle}.jpg`);
  return [
    { reqId: "REQ-1", value: `ss-twibbon-${handle}.jpg`, submittedAt },
    one("REQ-2", `ss-follow-ig-${handle}.jpg`),
    one("REQ-3", `ss-komen-tag-${handle}.jpg`),
    { ...one("REQ-4", groups[0]), files: partial ? [] : groups },
    one("REQ-5", `ss-story-ig-${handle}.jpg`),
  ];
}

const registrationsBuilt: Registration[] = [];
const paymentsBuilt: Payment[] = [];
let freeIdx = 0;
let vipIdx = 0;
let paySeq = 0;

function webhook(id: string, atIso: string, event: string, ok: boolean, result: string, ref: string, amount: number): WebhookLog {
  return {
    id,
    at: atIso,
    event,
    signature: ok ? "VALID" : "INVALID",
    httpStatus: ok ? 200 : 401,
    result,
    payload: JSON.stringify(
      { event, data: { merchant_ref: ref, amount, currency: "IDR", channel: "QRIS", status: event.split(".").pop()?.toUpperCase() } },
      null,
      2,
    ),
  };
}

function makePayment(p: Participant, reg: Registration, status: PayStatus, createdAt: string, opt: Partial<Payment> = {}): Payment {
  paySeq += 1;
  const reference = `AC-QR-2612-${pad(paySeq * 37 + 1000, 5)}`;
  const amount = EVENT.vipPrice;
  const expiresAt = addMinutes(createdAt, 60 * 24);
  const pay: Payment = {
    id: `PAY-${pad(paySeq, 4)}`,
    reference,
    invoice: `INV/AC/2026/12/${pad(paySeq, 4)}`,
    registrationId: reg.id,
    participantId: p.id,
    amount,
    status,
    method: "-",
    createdAt,
    expiresAt,
    history: [{ at: createdAt, status: "PENDING", by: "Sistem", note: "Tagihan QRIS dibuat (API-PAY-01)" }],
    webhooks: [],
    ...opt,
  };
  const wh = (n: number) => `WH-${pad(paySeq, 4)}-${n}`;
  if (status === "PAID") {
    const paidAt = addMinutes(createdAt, 3 + ((paySeq * 7) % 40));
    pay.paidAt = paidAt;
    pay.providerRef = `DANA${pad(20261200 + paySeq, 8)}${pad((paySeq * 7919) % 100000, 5)}`;
    const viaInquiry = paySeq % 5 === 0;
    pay.method = viaInquiry ? "INQUIRY" : "WEBHOOK";
    if (viaInquiry) {
      pay.webhooks.push(
        webhook(wh(1), addMinutes(paidAt, 2), "inquiry.status", true, "Inquiry worker: SUCCESS, nominal cocok", reference, amount),
      );
    } else {
      pay.webhooks.push(
        webhook(wh(1), paidAt, "qris.payment.success", true, "Diproses: signature valid, inquiry SUCCESS, nominal cocok", reference, amount),
      );
      if (paySeq % 3 === 0)
        pay.webhooks.push(
          webhook(wh(2), addMinutes(paidAt, 1), "qris.payment.success", true, "Duplikat (event id sama) — diabaikan, respons 200", reference, amount),
        );
    }
    pay.history.push({
      at: paidAt,
      status: "PAID",
      by: "Sistem",
      note: viaInquiry ? "Diverifikasi melalui inquiry berkala" : "Diverifikasi melalui webhook + inquiry",
    });
  } else if (status === "PROCESSING") {
    const t = addMinutes(createdAt, 6);
    pay.webhooks.push(webhook(wh(1), t, "qris.payment.processing", true, "Status diproses provider", reference, amount));
    pay.history.push({ at: t, status: "PROCESSING", by: "Sistem", note: "Provider melaporkan pembayaran sedang diproses" });
  } else if (status === "FAILED") {
    const t = addMinutes(createdAt, 9);
    pay.webhooks.push(webhook(wh(1), t, "qris.payment.failed", true, "Provider melaporkan gagal (saldo tidak cukup)", reference, amount));
    pay.history.push({ at: t, status: "FAILED", by: "Sistem", note: "Pembayaran gagal di aplikasi pembayar" });
  } else if (status === "EXPIRED") {
    pay.history.push({ at: expiresAt, status: "EXPIRED", by: "Worker", note: "Melewati batas waktu pembayaran" });
  } else if (status === "CANCELLED") {
    const t = addMinutes(createdAt, 25);
    pay.history.push({ at: t, status: "CANCELLED", by: p.name, note: "Dibatalkan peserta (ganti metode/mapel)" });
  } else if (status === "PENDING" && paySeq % 2 === 1) {
    pay.webhooks.push(
      webhook(wh(1), addMinutes(createdAt, 4), "qris.payment.success", false, "Signature tidak valid — status tidak diubah, alert dikirim", reference, amount),
    );
  }
  return pay;
}

participants.forEach((p, i) => {
  if (i % 12 === 11) return; // akun tanpa pendaftaran
  const isVip = i % 5 === 0 || i % 5 === 2;
  const createdAt = addMinutes(p.registeredAt, 35 + ((i * 19) % 300));
  const id = `REG-2612-${pad(i + 101, 4)}`;
  const reg: Registration = {
    id,
    participantId: p.id,
    type: isVip ? "VIP" : "FREE",
    subjects: pickSubjects(p.level, i),
    status: "DRAFT",
    createdAt,
    submissions: [],
    history: [{ at: createdAt, status: "DRAFT", by: p.name, note: "Mapel dipilih, buku panduan diakui" }],
  };
  const submittedAt = addMinutes(createdAt, 12 + (i % 9) * 4);

  if (!isVip) {
    const status = freeCycle[freeIdx % freeCycle.length];
    freeIdx += 1;
    reg.status = status;
    reg.submissions = submissionsFor(p, i, status, submittedAt);
    if (status !== "DRAFT") {
      reg.submittedAt = submittedAt;
      reg.history.push({ at: submittedAt, status: "PENDING_REVIEW", by: p.name, note: "Bukti syarat Gratis diajukan" });
    }
    if (status === "ACTIVE" || status === "REJECTED") {
      const decidedAt = addMinutes(submittedAt, 60 * (3 + (i % 20)));
      reg.decidedAt = decidedAt;
      reg.decidedBy = reviewers[i % reviewers.length];
      if (status === "REJECTED") reg.rejectReason = rejectReasons[i % rejectReasons.length];
      reg.history.push({ at: decidedAt, status, by: reg.decidedBy, note: status === "REJECTED" ? reg.rejectReason : "Semua syarat valid" });
    }
    if (status === "CANCELLED") {
      reg.history.push({ at: addMinutes(submittedAt, 90), status: "CANCELLED", by: p.name, note: "Peserta beralih ke pendaftaran VIP berikutnya" });
    }
  } else {
    const payStatus = payCycle[vipIdx % payCycle.length];
    vipIdx += 1;
    reg.submittedAt = submittedAt;
    reg.history.push({ at: submittedAt, status: "AWAITING_PAYMENT", by: p.name, note: "VIP diajukan, pernyataan tanpa refund disetujui" });
    reg.status = payStatus === "PAID" ? "ACTIVE" : "AWAITING_PAYMENT";

    // Beberapa peserta punya tagihan lama yang kedaluwarsa sebelum membayar lagi.
    if (payStatus === "PAID" && vipIdx % 3 === 0) {
      paymentsBuilt.push(makePayment(p, reg, "EXPIRED", addMinutes(submittedAt, 1)));
      const next = makePayment(p, reg, "PAID", addMinutes(submittedAt, 60 * 26));
      paymentsBuilt.push(next);
      reg.history.push({ at: next.paidAt!, status: "ACTIVE", by: "Sistem", note: `Pembayaran ${next.reference} lunas` });
    } else {
      // Tagihan yang belum final selalu baru (kedaluwarsa 24 jam, FRL-PAY-05 TBD).
      const live = payStatus === "PENDING" || payStatus === "PROCESSING" || payStatus === "FAILED";
      const payAt = live ? addMinutes(NOW_ISO, -(25 + ((vipIdx * 97) % 600))) : addMinutes(submittedAt, 1);
      const pay = makePayment(p, reg, payStatus, payAt);
      paymentsBuilt.push(pay);
      if (pay.status === "PAID") reg.history.push({ at: pay.paidAt!, status: "ACTIVE", by: "Sistem", note: `Pembayaran ${pay.reference} lunas` });
    }
  }
  registrationsBuilt.push(reg);
});

/* Kasus galat UI-ADM-07: berkas gagal dimuat & konflik review staf lain. */
(() => {
  const queue = registrationsBuilt.filter((r) => r.status === "PENDING_REVIEW");
  const brokenReg = queue[1];
  if (brokenReg) brokenReg.submissions = brokenReg.submissions.map((s) => (s.reqId === "REQ-2" ? { ...s, broken: true } : s));
  if (queue[3]) queue[3].conflictReviewer = "Dewi Lestari (Panitia)";
})();

/* Anomali (FRL-PAY-07, E2): dibuat eksplisit agar mudah didemokan. */
(() => {
  const pending = paymentsBuilt.find((x) => x.status === "PENDING");
  if (pending) {
    pending.receivedAmount = 3000;
    pending.anomaly = {
      kind: "AMOUNT_MISMATCH",
      detail: "Provider melaporkan dana masuk Rp3.000, tagihan Rp35.000. Status ditahan NEEDS_REVIEW.",
    };
    pending.webhooks.push(
      webhook(`WH-${pending.id.slice(4)}-9`, addMinutes(pending.createdAt, 11), "qris.payment.success", true, "Nominal tidak cocok (3000 ≠ 30000) — ditandai NEEDS_REVIEW", pending.reference, 3000),
    );
    pending.history.push({ at: addMinutes(pending.createdAt, 11), status: "PENDING", by: "Sistem", note: "Anomali: nominal tidak cocok" });
  }
  const expired = paymentsBuilt.filter((x) => x.status === "EXPIRED");
  const target = expired[expired.length - 1];
  if (target) {
    const t = addMinutes(target.expiresAt, 47);
    target.receivedAmount = target.amount;
    target.anomaly = {
      kind: "PAID_AFTER_EXPIRED",
      detail: "Dana Rp35.000 diterima 47 menit setelah tagihan kedaluwarsa. Status tidak diubah otomatis.",
    };
    target.webhooks.push(
      webhook(`WH-${target.id.slice(4)}-9`, t, "qris.payment.success", true, "Tagihan sudah EXPIRED — dicatat sebagai anomali", target.reference, target.amount),
    );
    target.history.push({ at: t, status: "EXPIRED", by: "Sistem", note: "Anomali: pembayaran setelah kedaluwarsa" });
  }
})();

export const registrations: Registration[] = registrationsBuilt;
export const payments: Payment[] = paymentsBuilt;

/* ------------------------------------------------------------------ */
/* Turunan: sesi ujian, sertifikat, poin                              */
/* ------------------------------------------------------------------ */

const examSlots = [
  { date: "2026-12-27T08:00:00+07:00", window: "Sab, 27 Des · 08.00–08.30 WIB" },
  { date: "2026-12-27T13:00:00+07:00", window: "Sab, 27 Des · 13.00–13.30 WIB" },
  { date: "2026-12-28T08:00:00+07:00", window: "Min, 28 Des · 08.00–08.30 WIB" },
  { date: "2026-12-28T13:00:00+07:00", window: "Min, 28 Des · 13.00–13.30 WIB" },
  { date: "2026-12-29T08:00:00+07:00", window: "Sen, 29 Des · 08.00–08.30 WIB" },
];

/** Sesi ujian terjadwal untuk pendaftaran ACTIVE (ujian 27–29 Des 2026). */
export function examSessionsFor(reg: Registration | undefined): ExamSession[] {
  if (!reg || reg.status !== "ACTIVE") return [];
  return reg.subjects.map((s, k) => ({
    subject: s,
    date: examSlots[k % examSlots.length].date,
    window: examSlots[k % examSlots.length].window,
    durationMinutes: subjectDuration(s),
    questions: 30,
    status: "NOT_STARTED",
  }));
}

export function pointsFor(p: Participant, reg: Registration | undefined): PointEntry[] {
  const out: PointEntry[] = [{ at: addMinutes(p.registeredAt, 20), label: "Melengkapi profil", points: 10 }];
  if (reg?.status === "ACTIVE") {
    const t = reg.decidedAt ?? reg.history[reg.history.length - 1].at;
    out.push(
      reg.type === "VIP"
        ? { at: t, label: "Pendaftaran VIP aktif", points: 50 }
        : { at: t, label: "Pendaftaran Gratis aktif", points: 20 },
    );
  }
  return out;
}

export const participantById = (id: string) => participants.find((p) => p.id === id);
export const registrationByParticipant = (id: string) => registrations.find((r) => r.participantId === id);
export const paymentsByRegistration = (id: string) => payments.filter((p) => p.registrationId === id);

/** Seri pendapatan harian sejak pendaftaran dibuka (1 Nov – 10 Des) dari pembayaran PAID. */
export function revenueSeries(list: Payment[], span = 40) {
  const days: { key: string; label: string; value: number; count: number }[] = [];
  for (let k = span - 1; k >= 0; k--) {
    const iso = addMinutes(NOW_ISO, -k * 60 * 24);
    days.push({ key: iso.slice(0, 10), label: String(Number(iso.slice(8, 10))), value: 0, count: 0 });
  }
  list.forEach((p) => {
    if (p.status !== "PAID" || !p.paidAt) return;
    const d = days.find((x) => x.key === p.paidAt!.slice(0, 10));
    if (d) {
      d.value += p.amount;
      d.count += 1;
    }
  });
  return days;
}
