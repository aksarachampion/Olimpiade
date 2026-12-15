/**
 * Gambar di soal (bank soal → ruang ujian). Dipakai klien & server, tanpa dependensi server.
 *
 * Kunci file disimpan di `questions.media_file_keys` (array, gambar batang soal) dan
 * `question_options.media_file_key` (satu gambar per opsi). Bentuk kunci dibatasi ketat
 * supaya kunci file lain (mis. bukti pembayaran) tidak bisa "ditempelkan" ke soal.
 */

export const QUESTION_MEDIA_MAX_BYTES = 2 * 1024 * 1024;
export const QUESTION_MEDIA_MAX_STEM = 3;
export const QUESTION_MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type QuestionMediaType = (typeof QUESTION_MEDIA_TYPES)[number];

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const QUESTION_MEDIA_KEY_RE = new RegExp(`^question-media/${UUID}/${UUID}\\.(png|jpg|webp)$`);

export function isQuestionMediaKey(value: unknown): value is string {
  return typeof value === "string" && QUESTION_MEDIA_KEY_RE.test(value);
}

/** Nilai kolom JSON `media_file_keys` → daftar kunci valid (data lama/rusak diabaikan). */
export function mediaKeysOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(isQuestionMediaKey) : [];
}

/** Cocokkan tanda tangan berkas (magic bytes) — tipe dari browser tidak dipercaya. */
export function sniffQuestionImage(bytes: Uint8Array): { contentType: QuestionMediaType; ext: "png" | "jpg" | "webp" } | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) return { contentType: "image/png", ext: "png" };
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { contentType: "image/jpeg", ext: "jpg" };
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { contentType: "image/webp", ext: "webp" };
  return null;
}

/** URL pratinjau untuk staf (Bank Soal). */
export const adminQuestionMediaUrl = (key: string) => `/api/admin/questions/media?key=${encodeURIComponent(key)}`;

/** URL gambar untuk peserta: hanya berlaku pada sesi ujiannya sendiri yang sedang berjalan. */
export const examQuestionMediaUrl = (sessionId: string, key: string) => `/api/exam/sessions/${sessionId}/media?key=${encodeURIComponent(key)}`;
