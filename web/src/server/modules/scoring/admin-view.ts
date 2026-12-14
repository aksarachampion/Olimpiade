import "server-only";
import { db } from "@/server/db";

/**
 * Read model penilaian untuk panel admin (UI-ADM-12). Semua angka dihitung dari
 * exam_sessions / exam_results yang tersimpan; tidak ada data contoh.
 * Penilaian ulang dan anulir tetap lewat scoring/service.ts.
 */

export async function listCompetitionsForAdmin() {
  return db.competition.findMany({
    orderBy: [{ eventStartAt: "desc" }, { createdAt: "desc" }],
    select: { id: true, name: true, status: true },
  });
}

/** Total poin maksimal paket saat ini (tanpa soal dianulir) per jadwal mapel. */
async function expectedMaxBySubject(ids: string[]) {
  const pkg = await db.competitionSubjectQuestion.findMany({
    where: { competitionSubjectId: { in: ids } },
    select: { competitionSubjectId: true, pointsSnapshot: true, question: { select: { isAnnulled: true } } },
  });
  const max = new Map<string, { max: number; questions: number; annulled: number }>();
  for (const p of pkg) {
    const m = max.get(p.competitionSubjectId) ?? { max: 0, questions: 0, annulled: 0 };
    m.questions++;
    if (p.question.isAnnulled) m.annulled++;
    else m.max += p.pointsSnapshot;
    max.set(p.competitionSubjectId, m);
  }
  return max;
}

export async function getScoringOverview(competitionId?: string) {
  const now = new Date();
  const [competitions, subjects] = await Promise.all([
    listCompetitionsForAdmin(),
    db.competitionSubject.findMany({
      where: competitionId ? { competitionId } : {},
      orderBy: [{ windowStartAt: "asc" }],
      select: {
        id: true,
        status: true,
        packageStatus: true,
        windowStartAt: true,
        windowEndAt: true,
        competition: { select: { id: true, name: true } },
        subject: { select: { name: true, educationLevel: { select: { name: true, code: true } } } },
        _count: { select: { registrationSubjects: { where: { registration: { status: "ACTIVE" } } } } },
      },
    }),
  ]);
  const ids = subjects.map((s) => s.id);
  const [byStatus, results, flagged, published, pkg] = await Promise.all([
    db.examSession.groupBy({ by: ["competitionSubjectId", "status"], where: { competitionSubjectId: { in: ids } }, _count: { _all: true } }),
    db.examResult.findMany({
      where: { isCurrent: true, examSession: { competitionSubjectId: { in: ids }, status: "SCORED" } },
      select: { totalPoints: true, maxPoints: true, correctCount: true, wrongCount: true, scoringVersion: true, scoredAt: true, examSession: { select: { competitionSubjectId: true } } },
    }),
    db.examSession.groupBy({ by: ["competitionSubjectId"], where: { competitionSubjectId: { in: ids }, violationCount: { gt: 0 } }, _count: { _all: true } }),
    db.rankingRun.groupBy({ by: ["competitionSubjectId"], where: { competitionSubjectId: { in: ids }, status: "PUBLISHED" }, _count: { _all: true } }),
    expectedMaxBySubject(ids),
  ]);

  const rows = subjects.map((s) => {
    const count = (status: string) => byStatus.find((b) => b.competitionSubjectId === s.id && b.status === status)?._count._all ?? 0;
    const mine = results.filter((r) => r.examSession.competitionSubjectId === s.id);
    const p = pkg.get(s.id) ?? { max: 0, questions: 0, annulled: 0 };
    const inProgress = count("IN_PROGRESS");
    const total = mine.reduce((sum, r) => sum + r.totalPoints, 0);
    return {
      id: s.id,
      eventId: s.competition.id,
      event: s.competition.name,
      subject: s.subject.name,
      level: s.subject.educationLevel.name,
      status: s.status,
      packageStatus: s.packageStatus,
      windowStartAt: s.windowStartAt,
      windowEndAt: s.windowEndAt,
      windowClosed: now > s.windowEndAt,
      registered: s._count.registrationSubjects,
      sessions: { inProgress, submitted: count("SUBMITTED"), scored: count("SCORED"), void: count("VOID") },
      package: { questions: p.questions, annulled: p.annulled, maxPoints: p.max },
      stats: {
        average: mine.length ? Math.round((total / mine.length) * 10) / 10 : null,
        highest: mine.length ? Math.max(...mine.map((r) => r.totalPoints)) : null,
        lowest: mine.length ? Math.min(...mine.map((r) => r.totalPoints)) : null,
        latestVersion: mine.length ? Math.max(...mine.map((r) => r.scoringVersion)) : null,
        lastScoredAt: mine.length ? new Date(Math.max(...mine.map((r) => r.scoredAt.getTime()))) : null,
      },
      anomalies: {
        /** Sudah dikirim tetapi belum punya nilai (job penilaian gagal/tertunda). */
        pending: count("SUBMITTED"),
        /** Masih "mengerjakan" padahal jendela ujian sudah tutup (menunggu kirim otomatis). */
        stuck: now > s.windowEndAt ? inProgress : 0,
        /** Nilai dihitung dengan poin maksimal berbeda dari paket sekarang (mis. ada anulir baru). */
        stale: p.questions ? mine.filter((r) => r.maxPoints !== p.max).length : 0,
        /** Tidak menjawab satu soal pun. */
        blank: mine.filter((r) => r.correctCount + r.wrongCount === 0).length,
        /** Tercatat pernah keluar halaman ujian / pelanggaran. */
        violations: flagged.find((f) => f.competitionSubjectId === s.id)?._count._all ?? 0,
      },
      rankingPublished: (published.find((r) => r.competitionSubjectId === s.id)?._count._all ?? 0) > 0,
    };
  });
  return { competitions, subjects: rows };
}

/** Rincian sesi + hasil terkini satu jadwal mapel. */
export async function getScoringSessions(competitionSubjectId: string) {
  const [pkg, sessions] = await Promise.all([
    expectedMaxBySubject([competitionSubjectId]),
    db.examSession.findMany({
      where: { competitionSubjectId },
      orderBy: [{ submittedAt: "asc" }, { startedAt: "asc" }],
      select: {
        id: true,
        status: true,
        submitType: true,
        startedAt: true,
        submittedAt: true,
        violationCount: true,
        user: { select: { email: true } },
        registrationSubject: { select: { registration: { select: { fullNameSnapshot: true, schoolNameSnapshot: true } } } },
        results: { orderBy: { scoringVersion: "desc" }, select: { scoringVersion: true, isCurrent: true, totalPoints: true, maxPoints: true, correctCount: true, wrongCount: true, blankCount: true, durationMs: true, scoredAt: true, scoredByJob: true } },
      },
    }),
  ]);
  const expectedMax = pkg.get(competitionSubjectId)?.max ?? 0;
  return {
    expectedMax,
    sessions: sessions.map((s) => {
      const current = s.results.find((r) => r.isCurrent) ?? null;
      const reg = s.registrationSubject.registration;
      return {
        id: s.id,
        name: reg.fullNameSnapshot,
        school: reg.schoolNameSnapshot,
        email: s.user.email,
        status: s.status,
        submitType: s.submitType,
        startedAt: s.startedAt,
        submittedAt: s.submittedAt,
        violationCount: s.violationCount,
        versions: s.results.length,
        result: current
          ? {
              version: current.scoringVersion,
              totalPoints: current.totalPoints,
              maxPoints: current.maxPoints,
              correct: current.correctCount,
              wrong: current.wrongCount,
              blank: current.blankCount,
              durationMs: Number(current.durationMs),
              scoredAt: current.scoredAt,
              job: current.scoredByJob,
              stale: expectedMax > 0 && current.maxPoints !== expectedMax,
            }
          : null,
      };
    }),
  };
}
