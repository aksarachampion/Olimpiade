/**
 * Aturan baku Bank Soal, pembagian paket 30 nomor, bobot otomatis, dan perhitungan skor.
 * Murni TypeScript tanpa dependensi agar dipakai bersama oleh backend, frontend, dan unit test.
 */

export type PackageDifficulty = "EASY" | "MEDIUM" | "HARD" | "VERY_HARD";

export const PACKAGE_DIFFICULTIES: readonly PackageDifficulty[] = [
  "EASY",
  "MEDIUM",
  "HARD",
  "VERY_HARD",
] as const;

export const DIFFICULTY_ORDER: Record<PackageDifficulty, number> = {
  EASY: 0,
  MEDIUM: 1,
  HARD: 2,
  VERY_HARD: 3,
};

export const DIFFICULTY_LABEL: Record<PackageDifficulty, string> = {
  EASY: "Mudah",
  MEDIUM: "Sedang",
  HARD: "Sulit",
  VERY_HARD: "Sangat Sulit",
};

/** Bobot otomatis per tingkat kesulitan (tidak boleh diubah manual oleh admin). */
export const DIFFICULTY_WEIGHTS: Record<PackageDifficulty, number> = {
  EASY: 2,
  MEDIUM: 3,
  HARD: 4,
  VERY_HARD: 5,
};

export function pointsForDifficulty(difficulty: PackageDifficulty): number {
  return DIFFICULTY_WEIGHTS[difficulty];
}

export function difficultyOptionLabel(difficulty: PackageDifficulty): string {
  return `${DIFFICULTY_LABEL[difficulty]} (${DIFFICULTY_WEIGHTS[difficulty]} Poin)`;
}

export type FixedPackageSlotRule = {
  difficulty: PackageDifficulty;
  numberFrom: number;
  numberTo: number;
  count: number;
  points: number;
};

/**
 * Pembagian tetap 30 soal per paket mata pelajaran:
 * - 1–9   : Mudah (9 soal × 2 poin = 18)
 * - 10–17 : Sedang (8 soal × 3 poin = 24)
 * - 18–24 : Sulit (7 soal × 4 poin = 28)
 * - 25–30 : Sangat Sulit (6 soal × 5 poin = 30)
 * Total = 30 soal, maksimal = 100 poin.
 */
export const FIXED_PACKAGE_SLOTS: readonly FixedPackageSlotRule[] = [
  { difficulty: "EASY", numberFrom: 1, numberTo: 9, count: 9, points: 2 },
  { difficulty: "MEDIUM", numberFrom: 10, numberTo: 17, count: 8, points: 3 },
  { difficulty: "HARD", numberFrom: 18, numberTo: 24, count: 7, points: 4 },
  { difficulty: "VERY_HARD", numberFrom: 25, numberTo: 30, count: 6, points: 5 },
] as const;

export const FIXED_PACKAGE_TOTAL_QUESTIONS = 30;
export const FIXED_PACKAGE_MAX_POINTS = 100;

/**
 * Kapasitas daftar Bank Soal (tanpa filter jenjang/mapel) dan ubah status massal.
 * Kebutuhan saat ini ±33 mapel × 5 paket × 30 soal = 4.950 soal; diberi ruang hingga 6.000.
 */
export const QUESTION_BANK_LIST_LIMIT = 6000;
/** Ubah status massal dikirim bertahap per batch ini agar tiap transaksi tetap singkat. */
export const QUESTION_BULK_STATUS_BATCH = 500;

export const DIFFICULTY_QUOTA: Record<PackageDifficulty, number> = {
  EASY: 9,
  MEDIUM: 8,
  HARD: 7,
  VERY_HARD: 6,
};

export const DIFFICULTY_RANGE_LABEL: Record<PackageDifficulty, string> = {
  EASY: "1–9",
  MEDIUM: "10–17",
  HARD: "18–24",
  VERY_HARD: "25–30",
};

export function ruleForQuestionNumber(questionNumber: number): FixedPackageSlotRule | null {
  return FIXED_PACKAGE_SLOTS.find((r) => questionNumber >= r.numberFrom && questionNumber <= r.numberTo) ?? null;
}

export function expectedDifficultyForNumber(questionNumber: number): PackageDifficulty | null {
  return ruleForQuestionNumber(questionNumber)?.difficulty ?? null;
}

/** Mengelompokkan dan mengurutkan daftar soal berdasarkan urutan tingkat kesulitan (Mudah → Sangat Sulit). */
export function groupAndSortQuestionsByDifficulty<T extends { difficulty: PackageDifficulty }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => DIFFICULTY_ORDER[a.difficulty] - DIFFICULTY_ORDER[b.difficulty]);
}

export type BankBandProgress = {
  difficulty: PackageDifficulty;
  label: string;
  numberFrom: number;
  numberTo: number;
  pointsPerQuestion: number;
  required: number;
  available: number;
  fulfilled: number;
  shortage: number;
  fulfilledPoints: number;
  maxBandPoints: number;
};

export type BankPackageSummary = {
  bands: BankBandProgress[];
  totalRequired: number;
  totalFulfilled: number;
  totalApproved: number;
  totalShortage: number;
  maxPoints: number;
  currentMaxPoints: number;
  isComplete: boolean;
};

/** Ringkasan progres pengisian 30 soal paket mapel dari jumlah soal berstatus APPROVED yang tersedia. */
export function summarizeBankPackageQuota(approvedCounts: Record<PackageDifficulty, number>): BankPackageSummary {
  const bands: BankBandProgress[] = FIXED_PACKAGE_SLOTS.map((slot) => {
    const available = Math.max(0, approvedCounts[slot.difficulty] ?? 0);
    const fulfilled = Math.min(available, slot.count);
    const shortage = Math.max(0, slot.count - available);
    return {
      difficulty: slot.difficulty,
      label: DIFFICULTY_LABEL[slot.difficulty],
      numberFrom: slot.numberFrom,
      numberTo: slot.numberTo,
      pointsPerQuestion: slot.points,
      required: slot.count,
      available,
      fulfilled,
      shortage,
      fulfilledPoints: fulfilled * slot.points,
      maxBandPoints: slot.count * slot.points,
    };
  });

  const totalFulfilled = bands.reduce((sum, b) => sum + b.fulfilled, 0);
  const totalApproved = bands.reduce((sum, b) => sum + b.available, 0);
  const totalShortage = FIXED_PACKAGE_TOTAL_QUESTIONS - totalFulfilled;
  const currentMaxPoints = bands.reduce((sum, b) => sum + b.fulfilledPoints, 0);

  return {
    bands,
    totalRequired: FIXED_PACKAGE_TOTAL_QUESTIONS,
    totalFulfilled,
    totalApproved,
    totalShortage,
    maxPoints: FIXED_PACKAGE_MAX_POINTS,
    currentMaxPoints,
    isComplete: totalShortage === 0,
  };
}

export type PackageEntryCandidate = {
  questionNumber: number;
  questionId: string;
  subjectId: string;
  expectedSubjectId: string;
  status: string;
  difficulty: PackageDifficulty;
  isAnnulled: boolean;
  pointsSnapshot?: number;
};

/** Validasi server-side komposisi paket 30 soal (nomor 1–30, 9/8/7/6, tanpa duplikat, total 100 poin). */
export function validatePackageComposition(
  entries: readonly PackageEntryCandidate[],
  questionCount = FIXED_PACKAGE_TOTAL_QUESTIONS,
) {
  const problems: string[] = [];
  if (questionCount !== FIXED_PACKAGE_TOTAL_QUESTIONS) {
    problems.push(`Jumlah soal paket harus tepat ${FIXED_PACKAGE_TOTAL_QUESTIONS} (tercatat ${questionCount}).`);
  }

  const byNumber = new Map<number, PackageEntryCandidate>();
  const seenQuestionIds = new Map<string, number>();
  const counts: Record<PackageDifficulty, number> = { EASY: 0, MEDIUM: 0, HARD: 0, VERY_HARD: 0 };

  for (const entry of entries) {
    if (byNumber.has(entry.questionNumber)) {
      problems.push(`Nomor ${entry.questionNumber} terisi lebih dari satu kali.`);
    } else {
      byNumber.set(entry.questionNumber, entry);
    }

    const prevNumber = seenQuestionIds.get(entry.questionId);
    if (prevNumber !== undefined) {
      problems.push(`Soal yang sama dipakai dua kali (nomor ${prevNumber} dan ${entry.questionNumber}).`);
    } else {
      seenQuestionIds.set(entry.questionId, entry.questionNumber);
    }

    if (entry.questionNumber < 1 || entry.questionNumber > FIXED_PACKAGE_TOTAL_QUESTIONS) {
      problems.push(`Nomor ${entry.questionNumber} berada di luar rentang 1–${FIXED_PACKAGE_TOTAL_QUESTIONS}.`);
    }
  }

  let maxPoints = 0;
  for (let n = 1; n <= FIXED_PACKAGE_TOTAL_QUESTIONS; n++) {
    const entry = byNumber.get(n);
    if (!entry) {
      problems.push(`Nomor ${n} belum diisi`);
      continue;
    }
    const rule = ruleForQuestionNumber(n)!;
    if (entry.subjectId !== entry.expectedSubjectId) {
      problems.push(`Nomor ${n}: soal dari mapel lain`);
    }
    if (entry.status !== "APPROVED") {
      problems.push(`Nomor ${n}: soal belum disetujui`);
    }
    if (entry.isAnnulled) {
      problems.push(`Nomor ${n}: soal sudah dianulir`);
    }
    if (entry.difficulty !== rule.difficulty) {
      problems.push(
        `Nomor ${n}: tingkat ${DIFFICULTY_LABEL[entry.difficulty]}, seharusnya ${DIFFICULTY_LABEL[rule.difficulty]}`,
      );
    }
    counts[entry.difficulty]++;
    maxPoints += entry.pointsSnapshot ?? rule.points;
  }

  for (const slot of FIXED_PACKAGE_SLOTS) {
    if (counts[slot.difficulty] !== slot.count) {
      problems.push(
        `Kuota ${DIFFICULTY_LABEL[slot.difficulty]} harus ${slot.count} soal (saat ini ${counts[slot.difficulty]}).`,
      );
    }
  }

  if (problems.length === 0 && maxPoints !== FIXED_PACKAGE_MAX_POINTS) {
    problems.push(`Total poin maksimal paket harus ${FIXED_PACKAGE_MAX_POINTS} (saat ini ${maxPoints}).`);
  }

  return {
    valid: problems.length === 0,
    problems,
    maxPoints,
    filled: seenQuestionIds.size,
    required: FIXED_PACKAGE_TOTAL_QUESTIONS,
    counts,
  };
}

export type ScoreableQuestion = {
  questionNumber: number;
  difficulty: PackageDifficulty;
  pointsSnapshot?: number;
  isAnnulled: boolean;
  correctOptionId: string | null | undefined;
  selectedOptionId: string | null | undefined;
};

export type ExamScoreBreakdown = Record<PackageDifficulty, { total: number; correct: number; points: number }>;

/**
 * Perhitungan nilai otomatis:
 * - Benar pada Mudah = 2, Sedang = 3, Sulit = 4, Sangat Sulit = 5 (atau pointsSnapshot paket terkunci).
 * - Salah atau kosong = 0 poin.
 * - Soal dianulir tidak dihitung.
 */
export function calculateExamScore(items: readonly ScoreableQuestion[]) {
  const breakdown: ExamScoreBreakdown = {
    EASY: { total: 0, correct: 0, points: 0 },
    MEDIUM: { total: 0, correct: 0, points: 0 },
    HARD: { total: 0, correct: 0, points: 0 },
    VERY_HARD: { total: 0, correct: 0, points: 0 },
  };
  let totalPoints = 0;
  let maxPoints = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;

  for (const item of items) {
    if (item.isAnnulled) continue;
    const pts = item.pointsSnapshot ?? pointsForDifficulty(item.difficulty);
    const b = breakdown[item.difficulty];
    b.total++;
    maxPoints += pts;

    if (!item.selectedOptionId) {
      blankCount++;
    } else if (item.correctOptionId && item.selectedOptionId === item.correctOptionId) {
      correctCount++;
      totalPoints += pts;
      b.correct++;
      b.points += pts;
    } else {
      wrongCount++;
    }
  }

  return {
    totalPoints,
    maxPoints,
    correctCount,
    wrongCount,
    blankCount,
    breakdown,
  };
}
