import "server-only";
import { normalizeCertificateLayout, type CertificateField, type CertificateFieldKey, type CertificateLayout } from "@/lib/certificate-layout";
import { PdfPage } from "@/server/demo/simple-pdf";
import { get } from "@/server/lib/blob";
import { toPdfImage, type PdfImage } from "@/server/lib/pdf-image";

/**
 * Pembuat PDF sertifikat. Bila sertifikat memakai template dengan gambar latar yang
 * tersedia, teks ditaruh di atas latar sesuai `layout`. Bila tidak (template bawaan,
 * file latar hilang, atau gambar rusak), dipakai desain bawaan Aksara Champion.
 */

export type CertificatePdfData = {
  number: string;
  verificationCode: string;
  recipientName: string;
  schoolName: string;
  event: string;
  subject: string;
  medalLabel: string;
  predikat: string;
  nilai: string;
  issuedAt: Date;
};

export type CertificateTemplateInput = { backgroundFileKey: string; layout: unknown } | null;

/** Template tanpa latar (dibuat otomatis saat menerbitkan tanpa template aktif). */
export const BUILTIN_BACKGROUND_KEY = "builtin:default";
export const TEMPLATE_BLOB_PREFIX = "certificate-templates/";

/** Hanya file yang diunggah lewat panel admin yang dipakai sebagai latar. */
export const isUploadedBackground = (key: string) => key.startsWith(TEMPLATE_BLOB_PREFIX);

// Lebar glyph Helvetica / Helvetica-Bold (AFM standar, per 1000 em) untuk karakter 32..126.
const HELVETICA = "278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584".split(",").map(Number);
const HELVETICA_BOLD = "278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584".split(",").map(Number);

/** Samakan dengan pembersihan di simple-pdf (font standar hanya ASCII aman). */
const ascii = (s: string) => s.replace(/[–—·]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\x7E]/g, "");

export function textWidth(s: string, size: number, bold: boolean) {
  const table = bold ? HELVETICA_BOLD : HELVETICA;
  let units = 0;
  for (const ch of ascii(s)) units += table[ch.charCodeAt(0) - 32] ?? 556;
  return (units / 1000) * size;
}

const LONG_DATE = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

function fieldValue(key: CertificateFieldKey, d: CertificatePdfData): string {
  switch (key) {
    case "title": return d.medalLabel;
    case "caption": return "";
    case "name": return d.recipientName;
    case "school": return d.schoolName;
    case "subject": return d.subject;
    case "event": return d.event;
    case "predikat": return `${d.predikat} (Nilai ${d.nilai})`;
    case "number": return d.number;
    case "verification": return d.verificationCode;
    case "date": return LONG_DATE.format(d.issuedAt);
  }
}

function drawField(page: PdfPage, field: CertificateField, value: string) {
  if (!field.show) return;
  let text = `${field.prefix}${value}`;
  if (field.uppercase) text = text.toUpperCase();
  text = ascii(text).trim();
  if (!text) return;
  let size = field.size;
  const max = field.maxWidth * page.width;
  const w = textWidth(text, size, field.bold);
  if (w > max) size = Math.max(6, Math.floor(((size * max) / w) * 10) / 10);
  const width = textWidth(text, size, field.bold);
  const anchor = field.x * page.width;
  const x = field.align === "center" ? anchor - width / 2 : field.align === "right" ? anchor - width : anchor;
  const y = Math.round(page.height * (1 - field.y) * 10) / 10;
  page.text(text, Math.round(x * 10) / 10, y, size, { bold: field.bold, color: field.color });
}

/** Halaman PDF dari latar + layout. Dipakai juga untuk pratinjau admin. */
export function renderTemplatePage(data: CertificatePdfData, background: PdfImage, layout: CertificateLayout) {
  const [w, h] = layout.orientation === "portrait" ? [595, 842] : [842, 595];
  const page = new PdfPage(w, h);
  page.image(background, 0, 0, w, h);
  for (const [key, field] of Object.entries(layout.fields) as [CertificateFieldKey, CertificateField][]) {
    drawField(page, field, fieldValue(key, data));
  }
  return page;
}

/** Desain bawaan (sebelum ada template), tetap dipakai sebagai cadangan. */
export function renderDefaultPage(data: CertificatePdfData) {
  const page = new PdfPage(842, 595);
  page.rect(0, 0, 842, 595, "#10194E")
    .rect(0, 560, 842, 35, "#45D8D0")
    .text("AKSARA CHAMPION", 60, 510, 16, { bold: true, color: "#55DED7" })
    .text(data.medalLabel.toUpperCase(), 60, 440, 34, { bold: true, color: "#FFFFFF" })
    .text(`Mata pelajaran: ${data.subject}`, 60, 395, 16, { color: "#FFFFFF" })
    .text("Diberikan kepada", 60, 350, 13, { color: "#B9C7FF" })
    .text(data.recipientName, 60, 318, 26, { bold: true, color: "#FFFFFF" })
    .text(`Asal sekolah/universitas: ${data.schoolName}`, 60, 290, 13, { color: "#FFFFFF" })
    .text(`Event: ${data.event}`, 60, 262, 13, { color: "#FFFFFF" })
    .text(`Predikat: ${data.predikat}    Nilai: ${data.nilai}`, 60, 226, 15, { bold: true, color: "#55DED7" })
    .text(`No. sertifikat: ${data.number}`, 60, 80, 10, { color: "#B9C7FF" })
    .text(`Kode verifikasi: ${data.verificationCode}`, 60, 64, 10, { color: "#B9C7FF" })
    .text(`Diterbitkan: ${data.issuedAt.toISOString().slice(0, 10)}`, 60, 48, 10, { color: "#B9C7FF" });
  return page;
}

// Kunci latar tidak pernah ditimpa (setiap unggahan memakai nama baru), jadi aman di-cache.
const cache = new Map<string, PdfImage>();
const CACHE_LIMIT = 6;

/** Muat & parse gambar latar dari Blob. null bila tidak ada/rusak (pemanggil memakai desain bawaan). */
export async function loadBackground(key: string): Promise<PdfImage | null> {
  if (!isUploadedBackground(key)) return null;
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const blob = await get(key, { access: "private" });
    if (!blob || blob.statusCode !== 200) return null;
    const bytes = Buffer.from(await new Response(blob.stream).arrayBuffer());
    const img = toPdfImage(bytes);
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
    cache.set(key, img);
    return img;
  } catch (err) {
    console.error("[sertifikat] latar template gagal dimuat", key, err);
    return null;
  }
}

/** Buat PDF sertifikat; `usedTemplate` false berarti memakai desain bawaan. */
export async function renderCertificatePdf(data: CertificatePdfData, template: CertificateTemplateInput) {
  const background = template ? await loadBackground(template.backgroundFileKey) : null;
  if (template && background) {
    return { buffer: renderTemplatePage(data, background, normalizeCertificateLayout(template.layout)).toBuffer(), usedTemplate: true };
  }
  return { buffer: renderDefaultPage(data).toBuffer(), usedTemplate: false };
}
