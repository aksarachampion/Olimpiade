import "server-only";
import { db } from "@/server/db";
import { notFound } from "@/server/lib/errors";
import { getSetting } from "@/server/lib/settings";
import { MEDAL_INFO, medalCutoffs, resolveMedal } from "@/lib/medal";
import { listCompetitionsForAdmin } from "@/server/modules/scoring/admin-view";

/**
 * Read model ranking untuk panel admin (UI-ADM-13). Perhitungan & publikasi tetap
 * lewat ranking/service.ts (POST /api/admin/ranking). Id staf tidak dikirim ke browser;
 * yang dikirim hanya nama dan penanda "dihitung oleh Anda".
 */

export async function getRankingOverview(actorId: string, competitionId?: string) {
  const [competitions, fourEyes, subjects] = await Promise.all([
    listCompetitionsForAdmin(),
    getSetting("ranking.four_eyes"),
    db.competitionSubject.findMany({
      where: competitionId ? { competitionId } : {},
      orderBy: [{ windowStartAt: "asc" }],
      select: {
        id: true,
        status: true,
        windowEndAt: true,
        competition: { select: { id: true, name: true } },
        subject: { select: { name: true, educationLevel: { select: { name: true } } } },
        rankingRuns: {
          orderBy: { version: "desc" },
          select: {
            id: true,
            version: true,
            status: true,
            participantCount: true,
            computedAt: true,
            computedById: true,
            publishedAt: true,
            computedBy: { select: { name: true } },
            publishedBy: { select: { name: true } },
          },
        },
      },
    }),
  ]);
  const ids = subjects.map((s) => s.id);
  const [byStatus, lastScored] = await Promise.all([
    db.examSession.groupBy({ by: ["competitionSubjectId", "status"], where: { competitionSubjectId: { in: ids } }, _count: { _all: true } }),
    db.examResult.findMany({
      where: { isCurrent: true, examSession: { competitionSubjectId: { in: ids } } },
      select: { scoredAt: true, examSession: { select: { competitionSubjectId: true } } },
    }),
  ]);
  const latestScore = new Map<string, number>();
  for (const r of lastScored) {
    const id = r.examSession.competitionSubjectId;
    latestScore.set(id, Math.max(latestScore.get(id) ?? 0, r.scoredAt.getTime()));
  }

  return {
    competitions,
    fourEyes,
    subjects: subjects.map((s) => {
      const count = (status: string) => byStatus.find((b) => b.competitionSubjectId === s.id && b.status === status)?._count._all ?? 0;
      const latest = s.rankingRuns[0];
      const scoredAt = latestScore.get(s.id);
      return {
        id: s.id,
        eventId: s.competition.id,
        event: s.competition.name,
        subject: s.subject.name,
        level: s.subject.educationLevel.name,
        status: s.status,
        windowClosed: new Date() > s.windowEndAt,
        sessions: { scored: count("SCORED"), unfinished: count("IN_PROGRESS") + count("SUBMITTED") },
        /** Ada nilai yang berubah setelah run terbaru dihitung (mis. rescore) → hitung ulang. */
        outdated: !!latest && !!scoredAt && scoredAt > latest.computedAt.getTime(),
        runs: s.rankingRuns.map((r) => ({
          id: r.id,
          version: r.version,
          status: r.status,
          participantCount: r.participantCount,
          computedAt: r.computedAt,
          computedBy: r.computedBy.name,
          computedByMe: r.computedById === actorId,
          publishedAt: r.publishedAt,
          publishedBy: r.publishedBy?.name ?? null,
          canPublish: r.status === "DRAFT" && (!fourEyes || r.computedById !== actorId),
        })),
      };
    }),
  };
}

/** Pratinjau satu run: urutan final + medal + alasan pemisah posisi. */
export async function getRankingRunPreview(actorId: string, rankingRunId: string) {
  const [fourEyes, run] = await Promise.all([
    getSetting("ranking.four_eyes"),
    db.rankingRun.findUnique({
      where: { id: rankingRunId },
      include: {
        computedBy: { select: { name: true } },
        publishedBy: { select: { name: true } },
        competitionSubject: { select: { id: true, competition: { select: { name: true } }, subject: { select: { name: true, educationLevel: { select: { name: true } } } } } },
        results: {
          orderBy: [{ rank: "asc" }, { id: "asc" }],
          select: {
            id: true,
            rank: true,
            totalPoints: true,
            durationMs: true,
            isTied: true,
            awardCategory: true,
            examSessionId: true,
            examResult: { select: { maxPoints: true, scoringVersion: true } },
            examSession: { select: { registrationSubject: { select: { registration: { select: { id: true, fullNameSnapshot: true, schoolNameSnapshot: true, registrationType: true } } } } } },
          },
        },
      },
    }),
  ]);
  if (!run) throw notFound("Ranking");
  const n = run.participantCount;
  const rows = run.results.map((r, i) => {
    const prev = run.results[i - 1];
    // Mengapa baris ini di bawah baris sebelumnya: nilai lebih rendah, durasi lebih lama, atau urutan id sesi (seri penuh).
    const tieBreak = !prev ? null : prev.totalPoints !== r.totalPoints ? null : prev.durationMs !== r.durationMs ? "DURATION" : "SESSION_ID";
    const medal = resolveMedal(r.awardCategory, r.rank, n);
    const reg = r.examSession.registrationSubject.registration;
    return {
      id: r.id,
      registrationId: reg.id,
      registrationType: reg.registrationType,
      position: i + 1,
      rank: r.rank,
      name: reg.fullNameSnapshot,
      school: reg.schoolNameSnapshot,
      totalPoints: r.totalPoints,
      maxPoints: r.examResult.maxPoints,
      scoringVersion: r.examResult.scoringVersion,
      durationMs: Number(r.durationMs),
      isTied: r.isTied,
      tieBreak,
      medal,
      medalLabel: medal ? MEDAL_INFO[medal].label : "-",
    };
  });
  const blockedByFourEyes = run.status === "DRAFT" && fourEyes && run.computedById === actorId;
  return {
    run: {
      id: run.id,
      version: run.version,
      status: run.status,
      participantCount: n,
      computedAt: run.computedAt,
      computedBy: run.computedBy.name,
      computedByMe: run.computedById === actorId,
      publishedAt: run.publishedAt,
      publishedBy: run.publishedBy?.name ?? null,
      checksum: run.checksum,
      parameters: run.parameters,
      canPublish: run.status === "DRAFT" && !blockedByFourEyes,
      blockedByFourEyes,
    },
    subject: {
      id: run.competitionSubject.id,
      event: run.competitionSubject.competition.name,
      subject: run.competitionSubject.subject.name,
      level: run.competitionSubject.subject.educationLevel.name,
    },
    fourEyes,
    cutoffs: medalCutoffs(n),
    rows,
  };
}
