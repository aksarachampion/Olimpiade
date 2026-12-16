import test from "node:test";
import assert from "node:assert/strict";
import {
  DIFFICULTY_QUOTA,
  DIFFICULTY_WEIGHTS,
  FIXED_PACKAGE_MAX_POINTS,
  FIXED_PACKAGE_SLOTS,
  FIXED_PACKAGE_TOTAL_QUESTIONS,
  calculateExamScore,
  difficultyOptionLabel,
  expectedDifficultyForNumber,
  groupAndSortQuestionsByDifficulty,
  pointsForDifficulty,
  summarizeBankPackageQuota,
  validatePackageComposition,
} from "../src/lib/question-package.ts";

test("bobot kesulitan otomatis dan label dropdown sesuai spesifikasi", () => {
  assert.deepEqual(DIFFICULTY_WEIGHTS, {
    EASY: 2,
    MEDIUM: 3,
    HARD: 4,
    VERY_HARD: 5,
  });
  assert.equal(pointsForDifficulty("EASY"), 2);
  assert.equal(pointsForDifficulty("MEDIUM"), 3);
  assert.equal(pointsForDifficulty("HARD"), 4);
  assert.equal(pointsForDifficulty("VERY_HARD"), 5);

  assert.equal(difficultyOptionLabel("EASY"), "Mudah (2 Poin)");
  assert.equal(difficultyOptionLabel("MEDIUM"), "Sedang (3 Poin)");
  assert.equal(difficultyOptionLabel("HARD"), "Sulit (4 Poin)");
  assert.equal(difficultyOptionLabel("VERY_HARD"), "Sangat Sulit (5 Poin)");
});

test("pembagian 30 soal tetap: 1-9 Mudah (9x2), 10-17 Sedang (8x3), 18-24 Sulit (7x4), 25-30 Sangat Sulit (6x5) = 100 poin", () => {
  assert.equal(FIXED_PACKAGE_TOTAL_QUESTIONS, 30);
  assert.equal(FIXED_PACKAGE_MAX_POINTS, 100);
  assert.deepEqual(DIFFICULTY_QUOTA, { EASY: 9, MEDIUM: 8, HARD: 7, VERY_HARD: 6 });

  const totalCount = FIXED_PACKAGE_SLOTS.reduce((s, r) => s + r.count, 0);
  const totalPoints = FIXED_PACKAGE_SLOTS.reduce((s, r) => s + r.count * r.points, 0);
  assert.equal(totalCount, 30);
  assert.equal(totalPoints, 100);

  for (let n = 1; n <= 9; n++) assert.equal(expectedDifficultyForNumber(n), "EASY");
  for (let n = 10; n <= 17; n++) assert.equal(expectedDifficultyForNumber(n), "MEDIUM");
  for (let n = 18; n <= 24; n++) assert.equal(expectedDifficultyForNumber(n), "HARD");
  for (let n = 25; n <= 30; n++) assert.equal(expectedDifficultyForNumber(n), "VERY_HARD");
  assert.equal(expectedDifficultyForNumber(0), null);
  assert.equal(expectedDifficultyForNumber(31), null);
});

test("pengelompokan dan pengurutan soal mengikuti urutan tingkat kesulitan", () => {
  const input = [
    { id: "v1", difficulty: "VERY_HARD" },
    { id: "m1", difficulty: "MEDIUM" },
    { id: "e1", difficulty: "EASY" },
    { id: "h1", difficulty: "HARD" },
    { id: "e2", difficulty: "EASY" },
  ];
  const sorted = groupAndSortQuestionsByDifficulty(input);
  assert.deepEqual(
    sorted.map((x) => x.id),
    ["e1", "e2", "m1", "h1", "v1"],
  );
});

test("ringkasan progres pengisian bank soal menghitung terisi, kekurangan, dan poin maksimal", () => {
  const partial = summarizeBankPackageQuota({ EASY: 5, MEDIUM: 8, HARD: 4, VERY_HARD: 3 });
  assert.equal(partial.totalFulfilled, 20);
  assert.equal(partial.totalShortage, 10);
  assert.equal(partial.currentMaxPoints, 5 * 2 + 8 * 3 + 4 * 4 + 3 * 5); // 10 + 24 + 16 + 15 = 65
  assert.equal(partial.maxPoints, 100);
  assert.equal(partial.isComplete, false);
  assert.deepEqual(
    partial.bands.map((b) => [b.fulfilled, b.required, b.shortage]),
    [
      [5, 9, 4],
      [8, 8, 0],
      [4, 7, 3],
      [3, 6, 3],
    ],
  );

  // Kelebihan soal di bank tidak membuat kuota melebihi 30 atau 100 poin (tidak dihitung ganda).
  const overflow = summarizeBankPackageQuota({ EASY: 15, MEDIUM: 10, HARD: 9, VERY_HARD: 8 });
  assert.equal(overflow.totalFulfilled, 30);
  assert.equal(overflow.totalApproved, 42);
  assert.equal(overflow.totalShortage, 0);
  assert.equal(overflow.currentMaxPoints, 100);
  assert.equal(overflow.isComplete, true);
});

function buildValidPackageEntries(subjectId = "subj-1") {
  const entries = [];
  for (let n = 1; n <= 30; n++) {
    const difficulty = expectedDifficultyForNumber(n);
    entries.push({
      questionNumber: n,
      questionId: `q-${n}`,
      subjectId,
      expectedSubjectId: subjectId,
      status: "APPROVED",
      difficulty,
      isAnnulled: false,
      pointsSnapshot: pointsForDifficulty(difficulty),
    });
  }
  return entries;
}

test("validasi komposisi paket menolak paket belum lengkap, soal ganda, salah tingkat, atau non-APPROVED", () => {
  const validEntries = buildValidPackageEntries();
  const ok = validatePackageComposition(validEntries, 30);
  assert.equal(ok.valid, true);
  assert.equal(ok.maxPoints, 100);
  assert.deepEqual(ok.counts, { EASY: 9, MEDIUM: 8, HARD: 7, VERY_HARD: 6 });

  // Paket belum lengkap (29 soal) tidak boleh valid/dipublikasikan.
  const incomplete = validatePackageComposition(validEntries.slice(0, 29), 30);
  assert.equal(incomplete.valid, false);
  assert.ok(incomplete.problems.some((p) => p.includes("Nomor 30")));

  // Satu soal dipakai dua kali harus ditolak.
  const dupEntries = buildValidPackageEntries();
  dupEntries[1] = { ...dupEntries[1], questionId: "q-1" };
  const dup = validatePackageComposition(dupEntries, 30);
  assert.equal(dup.valid, false);
  assert.ok(dup.problems.some((p) => p.includes("dipakai dua kali")));

  // Nomor 9 diisi Sedang (aturan lama 1-8 Mudah) harus ditolak.
  const wrongDiff = buildValidPackageEntries();
  wrongDiff[8] = { ...wrongDiff[8], difficulty: "MEDIUM" };
  const diffCheck = validatePackageComposition(wrongDiff, 30);
  assert.equal(diffCheck.valid, false);
  assert.ok(diffCheck.problems.some((p) => p.includes("Nomor 9")));

  // Soal belum APPROVED ditolak.
  const draftQ = buildValidPackageEntries();
  draftQ[0] = { ...draftQ[0], status: "DRAFT" };
  assert.equal(validatePackageComposition(draftQ, 30).valid, false);

  // Soal dari mapel lain ditolak.
  const otherSubj = buildValidPackageEntries();
  otherSubj[0] = { ...otherSubj[0], subjectId: "subj-other" };
  assert.equal(validatePackageComposition(otherSubj, 30).valid, false);
});

test("perhitungan nilai: benar semua 30 soal menghasilkan tepat 100 poin; salah dan kosong bernilai 0", () => {
  const allCorrect = Array.from({ length: 30 }, (_, idx) => {
    const n = idx + 1;
    const difficulty = expectedDifficultyForNumber(n);
    return {
      questionNumber: n,
      difficulty,
      isAnnulled: false,
      correctOptionId: `opt-${n}-a`,
      selectedOptionId: `opt-${n}-a`,
    };
  });
  const perfect = calculateExamScore(allCorrect);
  assert.equal(perfect.totalPoints, 100);
  assert.equal(perfect.maxPoints, 100);
  assert.equal(perfect.correctCount, 30);
  assert.equal(perfect.wrongCount, 0);
  assert.equal(perfect.blankCount, 0);
  assert.deepEqual(perfect.breakdown, {
    EASY: { total: 9, correct: 9, points: 18 },
    MEDIUM: { total: 8, correct: 8, points: 24 },
    HARD: { total: 7, correct: 7, points: 28 },
    VERY_HARD: { total: 6, correct: 6, points: 30 },
  });

  // Campuran benar, salah, kosong:
  // Benar 1 Mudah (2) + 1 Sedang (3) + 1 Sulit (4) + 1 Sangat Sulit (5) = 14 poin; salah/kosong = 0.
  const mixed = allCorrect.map((item, idx) => {
    if (idx === 0 || idx === 9 || idx === 17 || idx === 24) return item; // 1 benar per tingkat
    if (idx % 2 === 0) return { ...item, selectedOptionId: `opt-${item.questionNumber}-wrong` };
    return { ...item, selectedOptionId: null };
  });
  const res = calculateExamScore(mixed);
  assert.equal(res.totalPoints, 14);
  assert.equal(res.maxPoints, 100);
  assert.equal(res.correctCount, 4);
  assert.equal(res.wrongCount + res.blankCount, 26);
});
