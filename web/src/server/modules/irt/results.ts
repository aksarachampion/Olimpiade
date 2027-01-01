import "server-only";
import { db } from "@/server/db";
import { EVALUATION_ACCESS_PRICE, TRYOUT_SUBTESTS } from "@/lib/tryout";

/**
 * Hasil peserta untuk event IRT (Reguler IRT dan Try Out). Hanya peringkat yang dipublikasikan.
 * Evaluasi rinci hanya untuk VIP atau peserta yang membeli akses evaluasi event tersebut.
 */

export type ScoreStats = { participants: number; average: number; max: number; min: number };

function stats(values: number[]): ScoreStats {
  return {
    participants: values.length,
    average: values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0,
    max: values.length ? Math.max(...values) : 0,
    min: values.length ? Math.min(...values) : 0,
  };
}

export async function hasEvaluationAccess(userId: string, competitionId: string) {
  const registration = await db.registration.findUnique({
    where: { userId_competitionId: { userId, competitionId } },
    select: { registrationType: true, status: true },
  });
  if (!registration || registration.status !== "ACTIVE") return false;
  if (registration.registrationType === "VIP") return true;
  return Boolean(await db.eventEvaluationAccess.findUnique({ where: { userId_competitionId: { userId, competitionId } }, select: { id: true } }));
}

export type IrtSubjectResult = {
  competitionSubjectId: string;
  subject: string;
  attempted: boolean;
  score: number;
  rank: number | null;
  stats: ScoreStats;
  /** Hanya terisi bila peserta punya akses evaluasi. */
  evaluation: null | { theta: number; se: number; correct: number; wrong: number; blank: number; presented: number; percentile: number };
};

export type IrtEventResult = {
  competitionId: string;
  event: string;
  eventType: "REGULER" | "TRY_OUT";
  fullName: string;
  school: string;
  published: boolean;
  access: boolean;
  price: number;
  /** Tagihan evaluasi yang sedang berjalan. */
  pendingPayment: boolean;
  /** Try Out: nilai akhir, peringkat, dan statistik event. */
  overall: null | { score: number; rank: number | null; stats: ScoreStats };
  subjects: IrtSubjectResult[];
};

async function evaluationFor(examSessionId: string, runId: string, score: number, all: number[]) {
  const a = await db.irtAbilityEstimate.findUnique({ where: { runId_examSessionId: { runId, examSessionId } } });
  if (!a) return null;
  const below = all.filter((v) => v < score).length;
  return { theta: a.theta, se: a.se, correct: a.correct, wrong: a.wrong, blank: a.blank, presented: a.presented, percentile: all.length ? (below / all.length) * 100 : 0 };
}

export async function getIrtEventResult(userId: string, competitionId: string): Promise<IrtEventResult | null> {
  const registration = await db.registration.findUnique({
    where: { userId_competitionId: { userId, competitionId } },
    include: {
      competition: { select: { name: true, eventType: true, scoringMethod: true } },
      subjects: {
        include: {
          competitionSubject: { include: { subject: { select: { name: true, tryoutSubtest: true, sortOrder: true } } } },
          examSession: { select: { id: true } },
        },
      },
    },
  });
  if (!registration || registration.status !== "ACTIVE" || registration.competition.scoringMethod !== "IRT_2PL") return null;
  const isTryout = registration.competition.eventType === "TRY_OUT";
  const access = await hasEvaluationAccess(userId, competitionId);
  const pendingPayment = access
    ? false
    : (await db.payment.count({ where: { registrationId: registration.id, purpose: "EVALUATION_ACCESS", status: { in: ["PENDING", "PROCESSING", "PENDING_VERIFICATION", "REJECTED"] }, OR: [{ status: "PENDING_VERIFICATION" }, { expiresAt: { gt: new Date() } }] } })) > 0;

  const tryoutRun = isTryout
    ? await db.tryoutRankingRun.findFirst({
        where: { competitionId, status: "PUBLISHED" },
        include: { results: { select: { userId: true, rank: true, finalScore: true, subtestScores: true } } },
      })
    : null;
  const mine = tryoutRun?.results.find((r) => r.userId === userId) ?? null;

  const ordered = registration.subjects
    .slice()
    .sort((a, b) => (a.competitionSubject.subject.tryoutSubtest ?? a.competitionSubject.subject.sortOrder) - (b.competitionSubject.subject.tryoutSubtest ?? b.competitionSubject.subject.sortOrder));

  const subjects = await Promise.all(
    ordered.map(async (rs): Promise<IrtSubjectResult | null> => {
      const cs = rs.competitionSubject;
      const base = { competitionSubjectId: cs.id, subject: cs.subject.name };
      if (isTryout) {
        if (!tryoutRun) return null;
        const order = cs.subject.tryoutSubtest ?? TRYOUT_SUBTESTS.length;
        const all = tryoutRun.results.map((r) => r.subtestScores[order - 1] ?? 0);
        const score = mine?.subtestScores[order - 1] ?? 0;
        const runId = tryoutRun.sourceRunIds[order - 1];
        return {
          ...base,
          attempted: Boolean(rs.examSession),
          score,
          rank: null,
          stats: stats(all),
          evaluation: access && rs.examSession && runId ? await evaluationFor(rs.examSession.id, runId, score, all) : null,
        };
      }
      const run = await db.rankingRun.findFirst({
        where: { competitionSubjectId: cs.id, status: "PUBLISHED" },
        include: { results: { select: { userId: true, rank: true, score: true, examSessionId: true, examResult: { select: { breakdown: true } } } } },
      });
      if (!run) return null;
      const all = run.results.map((r) => r.score ?? 0);
      const row = run.results.find((r) => r.userId === userId) ?? null;
      const runId = (row?.examResult.breakdown as { calibrationRunId?: string } | undefined)?.calibrationRunId;
      return {
        ...base,
        attempted: Boolean(row),
        score: row?.score ?? 0,
        rank: row?.rank ?? null,
        stats: stats(all),
        evaluation: access && row && runId ? await evaluationFor(row.examSessionId, runId, row.score ?? 0, all) : null,
      };
    }),
  );
  const visible = subjects.filter((s): s is IrtSubjectResult => s !== null);

  return {
    competitionId,
    event: registration.competition.name,
    eventType: registration.competition.eventType,
    fullName: registration.fullNameSnapshot,
    school: registration.schoolNameSnapshot,
    published: isTryout ? Boolean(tryoutRun) : visible.length > 0,
    access,
    price: EVALUATION_ACCESS_PRICE,
    pendingPayment,
    overall: tryoutRun ? { score: mine?.finalScore ?? 0, rank: mine?.rank ?? null, stats: stats(tryoutRun.results.map((r) => r.finalScore)) } : null,
    subjects: visible,
  };
}
