import "server-only";
import { calculateExamScore } from "@/lib/question-package";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { invalidState } from "@/server/lib/errors";

/**
 * M-10 Penilaian otomatis.
 * - Benar = opsi terpilih adalah kunci; bobot Mudah 2, Sedang 3, Sulit 4, Sangat Sulit 5 (points_snapshot paket).
 * - Salah/kosong = 0 (WV-20, tanpa nilai negatif).
 * - Soal dianulir dikeluarkan dari perhitungan (rekomendasi DEC-37).
 * - Setiap penilaian ulang membuat versi baru (exam_results.scoring_version); yang lama tetap tersimpan.
 */

export async function scoreSession(sessionId: string, opts: { job?: string } = {}) {
  const s = await db.examSession.findUniqueOrThrow({
    where: { id: sessionId },
    include: {
      answers: { select: { questionNumber: true, selectedOptionId: true } },
      competitionSubject: { select: { competition: { select: { scoringMethod: true } } } },
    },
  });
  if (!["SUBMITTED", "SCORED"].includes(s.status) || !s.submittedAt) {
    throw invalidState("Sesi belum dikirim, belum bisa dinilai.");
  }
  // Event IRT dinilai lewat kalibrasi (modules/irt); sesi tetap SUBMITTED sampai dikalibrasi.
  if (s.competitionSubject.competition.scoringMethod === "IRT_2PL") return null;

  const pkg = await db.competitionSubjectQuestion.findMany({
    where: { competitionSubjectId: s.competitionSubjectId },
    select: {
      questionNumber: true,
      pointsSnapshot: true,
      difficultySnapshot: true,
      question: { select: { isAnnulled: true, options: { where: { isCorrect: true }, select: { id: true } } } },
    },
  });

  const answerBy = new Map(s.answers.map((a) => [a.questionNumber, a.selectedOptionId]));
  const { totalPoints: total, maxPoints: max, correctCount: correct, wrongCount: wrong, blankCount: blank, breakdown } = calculateExamScore(
    pkg.map((p) => ({
      questionNumber: p.questionNumber,
      difficulty: p.difficultySnapshot,
      pointsSnapshot: p.pointsSnapshot,
      isAnnulled: p.question.isAnnulled,
      correctOptionId: p.question.options[0]?.id ?? null,
      selectedOptionId: answerBy.get(p.questionNumber) ?? null,
    })),
  );

  const durationMs = BigInt(s.submittedAt.getTime() - s.startedAt.getTime());
  return db.$transaction(async (tx) => {
    const last = await tx.examResult.findFirst({ where: { examSessionId: s.id }, orderBy: { scoringVersion: "desc" } });
    await tx.examResult.updateMany({ where: { examSessionId: s.id, isCurrent: true }, data: { isCurrent: false } });
    const result = await tx.examResult.create({
      data: {
        examSessionId: s.id,
        scoringVersion: (last?.scoringVersion ?? 0) + 1,
        totalPoints: total,
        maxPoints: max,
        correctCount: correct,
        wrongCount: wrong,
        blankCount: blank,
        breakdown,
        durationMs,
        scoredByJob: opts.job,
      },
    });
    await tx.examSession.update({ where: { id: s.id }, data: { status: "SCORED" } });
    return result;
  });
}

/** Nilai semua sesi yang sudah dikirim pada satu mapel (setelah ujian ditutup). */
export async function scoreCompetitionSubject(competitionSubjectId: string) {
  const pending = await db.examSession.findMany({ where: { competitionSubjectId, status: "SUBMITTED" }, select: { id: true } });
  let scored = 0;
  for (const s of pending) if (await scoreSession(s.id, { job: "batch" })) scored++;
  return scored;
}

/** Penilaian ulang setelah anulir soal (F-051). Wajib alasan, tercatat. */
export async function rescoreCompetitionSubject(actor: Actor, competitionSubjectId: string, reason: string) {
  const irt = await db.competitionSubject.count({ where: { id: competitionSubjectId, competition: { scoringMethod: "IRT_2PL" } } });
  if (irt) throw invalidState("Event ini memakai IRT. Gunakan Kalibrasi IRT untuk menghitung ulang.");
  const published = await db.rankingRun.count({ where: { competitionSubjectId, status: "PUBLISHED" } });
  const sessions = await db.examSession.findMany({ where: { competitionSubjectId, status: { in: ["SUBMITTED", "SCORED"] } }, select: { id: true } });
  for (const s of sessions) await scoreSession(s.id, { job: "rescore" });
  await db.$transaction((tx) =>
    writeAudit(tx, { actor, action: "SCORING.RESCORE", entityType: "competition_subjects", entityId: competitionSubjectId, after: { sessions: sessions.length, rankingWasPublished: published > 0 }, reason }),
  );
  return { rescored: sessions.length, needsNewRanking: published > 0 };
}

/** Hasil milik peserta (UI-PAR hasil): hanya yang ranking-nya sudah dipublikasikan. */
export async function listMyResults(userId: string) {
  return db.examSession.findMany({
    where: { userId, status: "SCORED", competitionSubject: { rankingRuns: { some: { status: "PUBLISHED" } } } },
    include: {
      competitionSubject: { include: { subject: true, competition: { select: { name: true } } } },
      results: { where: { isCurrent: true } },
      rankings: { where: { rankingRun: { status: "PUBLISHED" } }, select: { rank: true, awardCategory: true, isTied: true } },
    },
    orderBy: { startedAt: "asc" },
  });
}
