import "server-only";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { invalidState, notFound } from "@/server/lib/errors";
import { IRT_ALGORITHM_VERSION, IRT_DEFAULT_OPTIONS, calibrate2pl, estimateAbility, thetaToScore, type IrtResponse } from "@/lib/irt-2pl";

/**
 * Kalibrasi IRT 2PL satu event-mapel dari respons peserta event itu sendiri.
 * - Soal dianulir tidak ikut.
 * - Butir yang tidak pernah ditampilkan = data kosong saat kalibrasi (tidak dicapai).
 * - Saat penilaian, semua butir tak terjawab pada sesi yang dikerjakan dihitung salah,
 *   agar melewati soal tidak menaikkan skor.
 * - Sesi tanpa satu pun jawaban: skor 0 dan tidak ikut kalibrasi.
 * Bila tidak layak, run tetap disimpan (audit) tetapi tidak ada skor yang ditulis.
 */

/** Minimal responden; dapat diubah lewat baris setting "irt.min_respondents" (tidak kurang dari 30). */
async function minRespondents() {
  const row = await db.setting.findUnique({ where: { key: "irt.min_respondents" }, select: { value: true } });
  const value = row?.value;
  return typeof value === "number" && Number.isInteger(value) ? Math.max(30, value) : IRT_DEFAULT_OPTIONS.minRespondents;
}

export async function calibrateCompetitionSubject(actor: Actor, competitionSubjectId: string) {
  const cs = await db.competitionSubject.findUnique({
    where: { id: competitionSubjectId },
    include: { competition: { select: { scoringMethod: true } } },
  });
  if (!cs) throw notFound("Jadwal mapel");
  if (cs.competition.scoringMethod !== "IRT_2PL") throw invalidState("Event ini memakai Bobot Soal, bukan IRT.");
  if (new Date() <= cs.windowEndAt) throw invalidState("Kalibrasi dilakukan setelah jendela ujian ditutup.");
  const running = await db.examSession.count({ where: { competitionSubjectId, status: "IN_PROGRESS" } });
  if (running) throw invalidState(`${running} sesi masih berjalan. Tunggu dikirim otomatis.`);
  const published = await db.rankingRun.count({ where: { competitionSubjectId, status: "PUBLISHED" } });
  const publishedTryout = await db.tryoutRankingRun.count({ where: { competitionId: cs.competitionId, status: "PUBLISHED" } });

  const [pkg, sessions] = await Promise.all([
    db.competitionSubjectQuestion.findMany({
      where: { competitionSubjectId },
      orderBy: { questionNumber: "asc" },
      select: { questionNumber: true, questionId: true, question: { select: { isAnnulled: true, options: { where: { isCorrect: true }, select: { id: true } } } } },
    }),
    db.examSession.findMany({
      where: { competitionSubjectId, status: { in: ["SUBMITTED", "SCORED"] } },
      orderBy: { id: "asc" },
      select: { id: true, startedAt: true, submittedAt: true, shownNumbers: true, answers: { select: { questionNumber: true, selectedOptionId: true } } },
    }),
  ]);
  const items = pkg.filter((p) => !p.question.isAnnulled);
  if (!items.length) throw invalidState("Paket soal mapel ini kosong.");
  if (!sessions.length) throw invalidState("Belum ada sesi yang dikirim.");

  const persons = sessions.map((s) => {
    const chosen = new Map(s.answers.filter((a) => a.selectedOptionId).map((a) => [a.questionNumber, a.selectedOptionId]));
    const shown = new Set([...s.shownNumbers, ...chosen.keys()]);
    let correct = 0;
    let wrong = 0;
    const calibration: IrtResponse[] = [];
    const scoring: IrtResponse[] = [];
    for (const item of items) {
      const selected = chosen.get(item.questionNumber);
      const right = selected !== undefined && selected === item.question.options[0]?.id;
      if (selected !== undefined) right ? correct++ : wrong++;
      scoring.push(right ? 1 : 0);
      calibration.push(selected !== undefined || shown.has(item.questionNumber) ? (right ? 1 : 0) : null);
    }
    const answered = correct + wrong;
    return {
      session: s,
      correct,
      wrong,
      blank: items.length - answered,
      answered,
      presented: items.filter((i) => shown.has(i.questionNumber)).length,
      calibration: answered ? calibration : items.map(() => null),
      scoring,
    };
  });

  const options = { ...IRT_DEFAULT_OPTIONS, minRespondents: await minRespondents() };
  const result = calibrate2pl(persons.map((p) => p.calibration), items.length, options);
  const abilities = result.viable
    ? persons.map((p) => {
        const ability = estimateAbility(p.scoring, result.items);
        return { ...p, theta: ability.theta, se: ability.se, score: p.answered ? thetaToScore(ability.theta) : 0 };
      })
    : [];

  if (!result.viable && (published || publishedTryout)) {
    throw invalidState(`Kalibrasi ulang tidak layak (${result.reasons.join(" ")}); skor yang sudah dipublikasikan dipertahankan.`);
  }

  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`irt-calibrate:${competitionSubjectId}`}))`;
      const last = await tx.irtCalibrationRun.findFirst({ where: { competitionSubjectId }, orderBy: { version: "desc" }, select: { version: true } });
      const run = await tx.irtCalibrationRun.create({
        data: {
          competitionSubjectId,
          version: (last?.version ?? 0) + 1,
          viable: result.viable,
          algorithmVersion: IRT_ALGORITHM_VERSION,
          respondents: result.respondents,
          iterations: result.iterations,
          converged: result.converged,
          options,
          reasons: result.reasons,
          createdById: actor.id,
          items: {
            create: items.map((item, j) => {
              const e = result.items[j]!;
              return { questionNumber: item.questionNumber, questionId: item.questionId, a: e.a, b: e.b, seA: e.seA, seB: e.seB, responses: e.responses, correct: e.correct, status: e.status };
            }),
          },
        },
      });
      if (result.viable) {
        await tx.irtAbilityEstimate.createMany({
          data: abilities.map((p) => ({
            runId: run.id,
            examSessionId: p.session.id,
            theta: p.theta,
            se: p.se,
            score: p.score,
            correct: p.correct,
            wrong: p.wrong,
            blank: p.blank,
            presented: p.presented,
            answered: p.answered,
          })),
        });
        for (const p of abilities) {
          const previous = await tx.examResult.findFirst({ where: { examSessionId: p.session.id }, orderBy: { scoringVersion: "desc" }, select: { scoringVersion: true } });
          await tx.examResult.updateMany({ where: { examSessionId: p.session.id, isCurrent: true }, data: { isCurrent: false } });
          await tx.examResult.create({
            data: {
              examSessionId: p.session.id,
              scoringVersion: (previous?.scoringVersion ?? 0) + 1,
              totalPoints: Math.round(p.score),
              maxPoints: 0,
              irtScore: p.score,
              correctCount: p.correct,
              wrongCount: p.wrong,
              blankCount: p.blank,
              breakdown: { method: IRT_ALGORITHM_VERSION, calibrationRunId: run.id },
              durationMs: BigInt((p.session.submittedAt ?? p.session.startedAt).getTime() - p.session.startedAt.getTime()),
              scoredByJob: `irt:v${run.version}`,
            },
          });
        }
        await tx.examSession.updateMany({ where: { id: { in: abilities.map((p) => p.session.id) } }, data: { status: "SCORED" } });
      }
      await writeAudit(tx, {
        actor,
        action: "IRT.CALIBRATE",
        entityType: "irt_calibration_runs",
        entityId: run.id,
        after: { competitionSubjectId, version: run.version, viable: result.viable, respondents: result.respondents, reasons: result.reasons },
      });
      return { runId: run.id, version: run.version, viable: result.viable, respondents: result.respondents, reasons: result.reasons, needsNewRanking: published + publishedTryout > 0 };
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}

/** Run kalibrasi layak terbaru satu event-mapel. */
export function latestViableRun(competitionSubjectId: string) {
  return db.irtCalibrationRun.findFirst({ where: { competitionSubjectId, viable: true }, orderBy: { version: "desc" } });
}

export function listCalibrationRuns(competitionSubjectId: string) {
  return db.irtCalibrationRun.findMany({
    where: { competitionSubjectId },
    orderBy: { version: "desc" },
    include: { items: { orderBy: { questionNumber: "asc" } } },
  });
}
