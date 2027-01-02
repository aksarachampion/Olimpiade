/**
 * Aturan murni (tanpa database) untuk aksi panitia atas sesi ujian dan pengingat H-1.
 * Dipisah agar bisa diuji langsung (tests/exam-admin-policy.test.mjs).
 */

/** Batas tambahan waktu per aksi (menit). */
export const EXTEND_MAX_PER_ACTION = 60;
/** Batas total perpanjangan satu sesi (menit), akumulasi semua aksi. */
export const EXTEND_MAX_TOTAL = 60;
/**
 * Deadline normal tidak pernah melewati akhir jendela (windowEndAt, lihat startExam).
 * Perpanjangan panitia boleh melewatinya, tetapi paling jauh sebanyak menit ini.
 */
export const EXTEND_MAX_PAST_WINDOW_END = 60;
/** Alasan minimal untuk aksi panitia atas sesi (dicatat di audit). */
export const SESSION_REASON_MIN = 10;

type Plan<T> = { ok: true; value: T } | { ok: false; message: string };

export function planExtension(
  s: { status: string; deadlineAt: Date; extendedMinutes: number },
  windowEndAt: Date,
  minutes: number,
  now: Date,
  graceSeconds: number,
): Plan<Date> {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > EXTEND_MAX_PER_ACTION) {
    return { ok: false, message: `Perpanjangan 1–${EXTEND_MAX_PER_ACTION} menit.` };
  }
  if (s.status !== "IN_PROGRESS") return { ok: false, message: "Sesi sudah selesai." };
  if (now.getTime() > s.deadlineAt.getTime() + graceSeconds * 1000) {
    return { ok: false, message: "Waktu sesi sudah habis dan akan dikumpulkan otomatis; perpanjangan tidak bisa lagi." };
  }
  if (s.extendedMinutes + minutes > EXTEND_MAX_TOTAL) {
    const left = Math.max(0, EXTEND_MAX_TOTAL - s.extendedMinutes);
    return { ok: false, message: `Total perpanjangan maksimal ${EXTEND_MAX_TOTAL} menit per sesi (sisa ${left} menit).` };
  }
  const next = new Date(s.deadlineAt.getTime() + minutes * 60_000);
  const cap = windowEndAt.getTime() + EXTEND_MAX_PAST_WINDOW_END * 60_000;
  if (next.getTime() > cap) {
    return { ok: false, message: `Batas selesai baru melewati akhir jendela ujian lebih dari ${EXTEND_MAX_PAST_WINDOW_END} menit.` };
  }
  return { ok: true, value: next };
}

/**
 * Reset penuh sesi: jawaban dihapus dan waktu dimulai ulang.
 * Hanya boleh bila hasil belum masuk ranking/sertifikat dan peserta masih boleh memulai ujian.
 */
export function planReset(
  s: { status: string },
  cs: { status: string; startCloseAt: Date; windowEndAt: Date; durationMinutes: number; durationSeconds?: number | null; packageStatus: string },
  blockers: { rankingResults: number; certificates: number },
  now: Date,
): Plan<{ deadlineAt: Date }> {
  if (s.status === "VOID") return { ok: false, message: "Sesi yang dibatalkan tidak bisa direset." };
  if (blockers.rankingResults > 0 || ["RANKED", "PUBLISHED"].includes(cs.status)) {
    return { ok: false, message: "Hasil sesi ini sudah masuk perhitungan ranking; reset tidak diizinkan." };
  }
  if (blockers.certificates > 0) return { ok: false, message: "Sertifikat mapel ini sudah diterbitkan untuk peserta; reset tidak diizinkan." };
  if (cs.packageStatus !== "LOCKED") return { ok: false, message: "Paket soal tidak terkunci; reset tidak bisa dilakukan." };
  if (now > cs.startCloseAt) return { ok: false, message: "Batas waktu mulai ujian sudah lewat; gunakan perpanjangan waktu, bukan reset." };
  const deadlineAt = new Date(Math.min(now.getTime() + (cs.durationSeconds ?? cs.durationMinutes * 60) * 1000, cs.windowEndAt.getTime()));
  return { ok: true, value: { deadlineAt } };
}

const WIB_MS = 7 * 3600_000;
const DAY_MS = 24 * 3600_000;

/** Rentang [start, end) untuk "besok" menurut tanggal WIB dari `now`, beserta tanggalnya (YYYY-MM-DD). */
export function tomorrowWibRange(now: Date) {
  const wibMidnightToday = Math.floor((now.getTime() + WIB_MS) / DAY_MS) * DAY_MS - WIB_MS;
  const start = new Date(wibMidnightToday + DAY_MS);
  const end = new Date(wibMidnightToday + 2 * DAY_MS);
  const date = new Date(start.getTime() + WIB_MS).toISOString().slice(0, 10);
  return { start, end, date };
}

/** Kode template notifikasi pengingat H-1 (unik per jadwal mapel, dipakai untuk idempotensi). */
export const reminderTemplateCode = (competitionSubjectId: string) => `EXAM_REMINDER_H1:${competitionSubjectId}`;
