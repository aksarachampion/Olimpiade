/** Aturan Try Out: tujuh subtes berurutan tetap. Dipakai backend, frontend, dan tes. */

export type TryoutSubtest = { order: number; code: string; name: string; questions: number; seconds: number };

export const TRYOUT_SUBTESTS: readonly TryoutSubtest[] = [
  { order: 1, code: "TO-PU", name: "Penalaran Umum", questions: 30, seconds: 30 * 60 },
  { order: 2, code: "TO-PPU", name: "Pengetahuan dan Pemahaman Umum", questions: 20, seconds: 15 * 60 },
  { order: 3, code: "TO-PBM", name: "Pemahaman Bacaan dan Menulis", questions: 20, seconds: 25 * 60 },
  { order: 4, code: "TO-PK", name: "Pengetahuan Kuantitatif", questions: 20, seconds: 20 * 60 },
  { order: 5, code: "TO-LIP", name: "Literasi Ilmu Pengetahuan", questions: 20, seconds: 42.5 * 60 },
  { order: 6, code: "TO-LBE", name: "Literasi Bahasa Inggris", questions: 20, seconds: 20 * 60 },
  { order: 7, code: "TO-PM", name: "Penalaran Matematika", questions: 20, seconds: 42.5 * 60 },
];

export const TRYOUT_TOTAL_QUESTIONS = TRYOUT_SUBTESTS.reduce((sum, s) => sum + s.questions, 0);
export const TRYOUT_TOTAL_SECONDS = TRYOUT_SUBTESTS.reduce((sum, s) => sum + s.seconds, 0);
export const TRYOUT_TARGET_COUNT = 4;
export const TRYOUT_LEVEL_CODE = "SMA";
export const EVALUATION_ACCESS_PRICE = 15_000;

export type TryoutTarget = { university: string; major: string };

export function durationLabel(seconds: number) {
  return `${(seconds / 60).toLocaleString("id-ID")} menit`;
}

/** Nilai akhir = rata-rata tujuh subtes berbobot sama; subtes yang tidak dikerjakan bernilai 0. Tanpa pembulatan. */
export function tryoutFinalScore(scores: readonly number[]) {
  return TRYOUT_SUBTESTS.reduce((sum, s) => sum + (scores[s.order - 1] ?? 0), 0) / TRYOUT_SUBTESTS.length;
}

export function formatScore(score: number) {
  return score.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Acak urutan nomor soal (Fisher–Yates) dengan sumber acak yang bisa diganti saat tes. */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
