import "server-only";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { getSetting } from "@/server/lib/settings";
import { notify } from "@/server/modules/notifications/service";
import { TRYOUT_SUBTESTS, tryoutFinalScore, type TryoutTarget } from "@/lib/tryout";

/**
 * Peringkat Try Out: rata-rata tujuh skor IRT berbobot sama, diurutkan tanpa pembulatan.
 * Nilai sama persis dipisahkan durasi total lebih cepat; bila sama juga, peringkat kembar.
 * Terpisah dari ranking_runs sehingga medal, sertifikat, dan reward lama tidak terpengaruh.
 */

export async function computeTryoutRanking(actor: Actor, competitionId: string) {
  const c = await db.competition.findUnique({
    where: { id: competitionId },
    include: { subjects: { include: { subject: { select: { tryoutSubtest: true, name: true } } } } },
  });
  if (!c) throw notFound("Event");
  if (c.eventType !== "TRY_OUT") throw invalidState("Peringkat gabungan hanya untuk event Try Out.");

  const subtests = TRYOUT_SUBTESTS.map((s) => c.subjects.find((cs) => cs.subject.tryoutSubtest === s.order));
  if (subtests.some((cs) => !cs)) throw invalidState("Jadwal tujuh subtes belum lengkap.");
  const ids = subtests.map((cs) => cs!.id);
  const running = await db.examSession.count({ where: { competitionSubjectId: { in: ids }, status: "IN_PROGRESS" } });
  if (running) throw invalidState(`${running} sesi masih berjalan.`);

  const runs = await Promise.all(
    ids.map((id) => db.irtCalibrationRun.findFirst({ where: { competitionSubjectId: id, viable: true }, orderBy: { version: "desc" }, include: { abilities: { select: { examSessionId: true, score: true } } } })),
  );
  const missing = TRYOUT_SUBTESTS.filter((_, i) => !runs[i]).map((s) => s.name);
  if (missing.length) throw invalidState(`Kalibrasi IRT belum layak untuk: ${missing.join(", ")}.`);
  const scoreBySession = new Map(runs.flatMap((r) => r!.abilities.map((a) => [a.examSessionId, a.score] as const)));

  const sessions = await db.examSession.findMany({
    where: { competitionSubjectId: { in: ids }, status: { in: ["SUBMITTED", "SCORED"] }, registrationSubject: { registration: { status: "ACTIVE" } } },
    select: { id: true, userId: true, competitionSubjectId: true, startedAt: true, submittedAt: true, registrationSubject: { select: { registrationId: true } } },
  });
  if (sessions.some((s) => !scoreBySession.has(s.id))) throw invalidState("Ada sesi yang belum ikut kalibrasi. Jalankan ulang kalibrasi IRT.");

  const people = new Map<string, { userId: string; scores: number[]; duration: number }>();
  for (const s of sessions) {
    const key = s.registrationSubject.registrationId;
    const person = people.get(key) ?? { userId: s.userId, scores: TRYOUT_SUBTESTS.map(() => 0), duration: 0 };
    person.scores[ids.indexOf(s.competitionSubjectId)] = scoreBySession.get(s.id)!;
    person.duration += (s.submittedAt ?? s.startedAt).getTime() - s.startedAt.getTime();
    people.set(key, person);
  }
  if (!people.size) throw invalidState("Belum ada peserta yang mengerjakan Try Out ini.");

  const ordered = [...people.entries()]
    .map(([registrationId, p]) => ({ registrationId, ...p, final: tryoutFinalScore(p.scores) }))
    .sort((a, b) => b.final - a.final || a.duration - b.duration || a.registrationId.localeCompare(b.registrationId));
  const rows = ordered.map((p, i) => ({ registrationId: p.registrationId, userId: p.userId, finalScore: p.final, subtestScores: p.scores, rank: i + 1, isTied: false, duration: p.duration }));
  for (let i = 1; i < rows.length; i++) {
    if (rows[i]!.finalScore === rows[i - 1]!.finalScore && rows[i]!.duration === rows[i - 1]!.duration) {
      rows[i]!.rank = rows[i - 1]!.rank;
      rows[i]!.isTied = rows[i - 1]!.isTied = true;
    }
  }

  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tryout-ranking:${competitionId}`}))`;
    const last = await tx.tryoutRankingRun.findFirst({ where: { competitionId }, orderBy: { version: "desc" }, select: { version: true } });
    const run = await tx.tryoutRankingRun.create({
      data: { competitionId, version: (last?.version ?? 0) + 1, participantCount: rows.length, computedById: actor.id, sourceRunIds: runs.map((r) => r!.id) },
    });
    await tx.tryoutRankingResult.createMany({ data: rows.map(({ duration: _duration, ...row }) => ({ ...row, runId: run.id })) });
    await writeAudit(tx, { actor, action: "TRYOUT_RANKING.COMPUTE", entityType: "tryout_ranking_runs", entityId: run.id, after: { version: run.version, participants: rows.length } });
    return run;
  });
}

export async function publishTryoutRanking(actor: Actor, runId: string) {
  const fourEyes = await getSetting("ranking.four_eyes");
  return db.$transaction(async (tx) => {
    const run = await tx.tryoutRankingRun.findUnique({ where: { id: runId }, include: { competition: { select: { name: true } }, results: { select: { userId: true } } } });
    if (!run) throw notFound("Peringkat");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tryout-ranking:${run.competitionId}`}))`;
    if (fourEyes && run.computedById === actor.id) throw new AppError("FORBIDDEN", "Peringkat harus dipublikasikan oleh staf lain (prinsip empat mata).");
    const claimed = await tx.tryoutRankingRun.updateMany({ where: { id: run.id, status: "DRAFT" }, data: { status: "PUBLISHED", publishedAt: new Date(), publishedById: actor.id } });
    if (claimed.count !== 1) throw invalidState("Peringkat ini sudah dipublikasikan atau digantikan.");
    await tx.tryoutRankingRun.updateMany({ where: { competitionId: run.competitionId, status: "PUBLISHED", id: { not: run.id } }, data: { status: "SUPERSEDED" } });
    await writeAudit(tx, { actor, action: "TRYOUT_RANKING.PUBLISH", entityType: "tryout_ranking_runs", entityId: run.id, after: { version: run.version } });
    for (const r of run.results) {
      await notify(tx, r.userId, "RESULT_PUBLISHED", `Hasil ${run.competition.name} sudah bisa dilihat.`, { email: true });
    }
    return { id: run.id, status: "PUBLISHED" as const };
  });
}

export type TryoutLeaderboardRow = { rank: number; isTied: boolean; name: string; school: string; university: string; major: string; score: number; isMe: boolean };

/** Leaderboard Try Out: tanpa skor per subtes. */
export async function tryoutLeaderboard(competitionId: string, currentUserId?: string): Promise<TryoutLeaderboardRow[]> {
  const run = await db.tryoutRankingRun.findFirst({
    where: { competitionId, status: "PUBLISHED" },
    include: {
      results: {
        orderBy: [{ rank: "asc" }, { registrationId: "asc" }],
        select: { rank: true, isTied: true, userId: true, finalScore: true, registration: { select: { fullNameSnapshot: true, schoolNameSnapshot: true, tryoutTargets: true } } },
      },
    },
  });
  return (run?.results ?? []).map((r) => {
    const target = (r.registration.tryoutTargets as TryoutTarget[] | null)?.[0];
    return {
      rank: r.rank,
      isTied: r.isTied,
      name: r.registration.fullNameSnapshot,
      school: r.registration.schoolNameSnapshot,
      university: target?.university ?? "-",
      major: target?.major ?? "-",
      score: r.finalScore,
      isMe: r.userId === currentUserId,
    };
  });
}

/** Ringkasan admin: status kalibrasi tiap subtes dan daftar run peringkat. */
export async function tryoutAdminOverview() {
  const events = await db.competition.findMany({
    where: { eventType: "TRY_OUT" },
    orderBy: { createdAt: "desc" },
    include: {
      subjects: {
        include: {
          subject: { select: { tryoutSubtest: true, name: true } },
          irtRuns: { orderBy: { version: "desc" }, take: 1 },
          _count: { select: { examSessions: true } },
        },
      },
      tryoutRankingRuns: { orderBy: { version: "desc" } },
    },
  });
  return events.map((e) => ({
    id: e.id,
    name: e.name,
    status: e.status,
    subtests: e.subjects
      .slice()
      .sort((a, b) => (a.subject.tryoutSubtest ?? 0) - (b.subject.tryoutSubtest ?? 0))
      .map((cs) => ({ id: cs.id, name: cs.subject.name, sessions: cs._count.examSessions, run: cs.irtRuns[0] ?? null })),
    rankings: e.tryoutRankingRuns,
  }));
}
