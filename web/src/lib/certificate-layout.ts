import { z } from "zod";

/**
 * Tata letak template sertifikat (kolom `certificate_templates.layout`).
 * Dipakai bersama oleh panel admin (editor) dan pembuat PDF di server.
 *
 * Koordinat relatif terhadap halaman (0–1), diukur dari KIRI-ATAS; `y` adalah garis dasar teks.
 * Ukuran huruf dalam pt (halaman A4 = 842 × 595 pt saat landscape).
 * Layout lama/parsial (mis. { name: { x, y } } dari seed) tetap terbaca: kolom yang
 * tidak ada memakai nilai bawaan.
 */

export const CERTIFICATE_FIELD_KEYS = ["title", "caption", "name", "school", "subject", "event", "predikat", "number", "verification", "date"] as const;
export type CertificateFieldKey = (typeof CERTIFICATE_FIELD_KEYS)[number];

export const CERTIFICATE_FIELD_LABELS: Record<CertificateFieldKey, { label: string; hint: string }> = {
  title: { label: "Judul / medal", hint: "Nama medal, mis. GOLD MEDAL atau PESERTA AKTIF" },
  caption: { label: "Teks tetap", hint: "Hanya teks awalan, mis. \"Diberikan kepada\"" },
  name: { label: "Nama peserta", hint: "Nama penerima sesuai pendaftaran" },
  school: { label: "Sekolah", hint: "Asal sekolah/universitas" },
  subject: { label: "Mata pelajaran", hint: "Mapel sertifikat" },
  event: { label: "Event", hint: "Nama event" },
  predikat: { label: "Predikat & nilai", hint: "mis. Gold (Nilai A+)" },
  number: { label: "Nomor sertifikat", hint: "Nomor unik sertifikat" },
  verification: { label: "Kode verifikasi", hint: "Kode untuk halaman verifikasi publik" },
  date: { label: "Tanggal terbit", hint: "mis. 15 Desember 2026" },
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export const certificateFieldSchema = z.object({
  show: z.boolean(),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  size: z.number().min(6).max(96),
  color: z.string().regex(HEX, "Warna harus format #RRGGBB."),
  bold: z.boolean(),
  align: z.enum(["left", "center", "right"]),
  /** Lebar maksimum (0–1 lebar halaman); teks yang lebih panjang diperkecil otomatis. */
  maxWidth: z.number().min(0.05).max(1),
  prefix: z.string().max(80),
  uppercase: z.boolean(),
});
export type CertificateField = z.infer<typeof certificateFieldSchema>;

export const certificateLayoutSchema = z.object({
  version: z.literal(1),
  orientation: z.enum(["landscape", "portrait"]),
  fields: z.object({
    title: certificateFieldSchema,
    caption: certificateFieldSchema,
    name: certificateFieldSchema,
    school: certificateFieldSchema,
    subject: certificateFieldSchema,
    event: certificateFieldSchema,
    predikat: certificateFieldSchema,
    number: certificateFieldSchema,
    verification: certificateFieldSchema,
    date: certificateFieldSchema,
  }),
});
export type CertificateLayout = z.infer<typeof certificateLayoutSchema>;

const f = (x: number, y: number, size: number, extra: Partial<CertificateField> = {}): CertificateField => ({
  show: true,
  x,
  y,
  size,
  color: "#10194E",
  bold: false,
  align: "center",
  maxWidth: 0.8,
  prefix: "",
  uppercase: false,
  ...extra,
});

/** Tata letak bawaan untuk latar terang (teks gelap, rata tengah, A4 landscape). */
export function defaultCertificateLayout(orientation: CertificateLayout["orientation"] = "landscape"): CertificateLayout {
  return {
    version: 1,
    orientation,
    fields: {
      title: f(0.5, 0.3, 30, { bold: true, uppercase: true }),
      caption: f(0.5, 0.38, 13, { prefix: "Diberikan kepada", color: "#5B6075" }),
      name: f(0.5, 0.47, 30, { bold: true, color: "#2F3FD9" }),
      school: f(0.5, 0.53, 14),
      subject: f(0.5, 0.6, 14, { prefix: "Mata pelajaran: " }),
      event: f(0.5, 0.65, 14),
      predikat: f(0.5, 0.71, 14, { bold: true, prefix: "Predikat: " }),
      number: f(0.08, 0.88, 10, { align: "left", maxWidth: 0.4, prefix: "No. sertifikat: ", color: "#5B6075" }),
      verification: f(0.08, 0.91, 10, { align: "left", maxWidth: 0.4, prefix: "Kode verifikasi: ", color: "#5B6075" }),
      date: f(0.92, 0.88, 10, { align: "right", maxWidth: 0.4, prefix: "Diterbitkan: ", color: "#5B6075" }),
    },
  };
}

/**
 * Baca layout dari database dengan toleran: tiap kolom yang valid dipakai, sisanya bawaan.
 * Tidak pernah melempar error (template lama tidak boleh membuat unduhan gagal).
 */
export function normalizeCertificateLayout(raw: unknown): CertificateLayout {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const orientation = obj.orientation === "portrait" ? "portrait" : "landscape";
  const base = defaultCertificateLayout(orientation);
  // Format v1 menyimpan kolom di `fields`; format lama/parsial menaruhnya di akar objek.
  const source = obj.fields && typeof obj.fields === "object" ? (obj.fields as Record<string, unknown>) : obj;
  for (const key of CERTIFICATE_FIELD_KEYS) {
    const value = source[key];
    if (!value || typeof value !== "object") continue;
    const merged = { ...base.fields[key], ...(value as object) };
    const parsed = certificateFieldSchema.safeParse(merged);
    if (parsed.success) base.fields[key] = parsed.data;
  }
  return base;
}

/** Nilai contoh untuk pratinjau template. */
export const SAMPLE_CERTIFICATE_DATA = {
  number: "AC-PRATINJAU-000001",
  verificationCode: "PRATINJAU-CONTOH",
  recipientName: "Nama Peserta Contoh",
  schoolName: "SMA Negeri 1 Contoh",
  event: "Aksara Champion 2026",
  subject: "Matematika",
  medalLabel: "Gold Medal",
  predikat: "Gold",
  nilai: "A+",
  issuedAt: new Date("2026-12-15T03:00:00Z"),
};
