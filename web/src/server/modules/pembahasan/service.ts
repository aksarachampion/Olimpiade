import "server-only";
import { z } from "zod";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { randomCode } from "@/server/lib/codes";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { mediaKeysOf } from "@/lib/question-media";
import { questionMediaKeys } from "@/server/modules/questions/media";
import { hasEvaluationAccess } from "@/server/modules/irt/results";
import { latestViableRun } from "@/server/modules/irt/service";

/**
 * Pembahasan soal per mata pelajaran (halaman Hasil peserta).
 * - Terbuka setelah ranking mapel dipublikasikan (hasil diumumkan), hanya untuk mapel yang diikuti peserta.
 * - Peserta VIP pada event tersebut: langsung terbuka.
 * - Peserta Gratis: membuka dengan "kunci" (kode) yang dibagikan panitia; satu kunci membuka satu mapel
 *   untuk satu pendaftaran dan mengurangi sisa pemakaian kunci.
 */

export type PembahasanState = "OPEN" | "LOCKED" | "NOT_PUBLISHED" | "NOT_TAKEN";

const CODE_PREFIX = "PB-";
const normalizeCode = (raw: string) => raw.trim().toUpperCase().replace(/\s+/g, "");

/** Status pembahasan untuk banyak mapel milik satu peserta (dipakai halaman Hasil). */
export async function pembahasanStatus(userId: string, competitionSubjectIds: string[]) {
  const out = new Map<string, { state: PembahasanState; registrationType: "VIP" | "FREE"; via: "VIP" | "KEY" | null }>();
  if (!competitionSubjectIds.length) return out;
  const [rows, published] = await Promise.all([
    db.registrationSubject.findMany({
      where: { competitionSubjectId: { in: competitionSubjectIds }, registration: { userId, status: "ACTIVE" } },
      select: {
        competitionSubjectId: true,
        examSession: { select: { status: true } },
        registration: { select: { registrationType: true, competitionId: true, pembahasanUnlocks: { where: { competitionSubjectId: { in: competitionSubjectIds } }, select: { competitionSubjectId: true } } } },
      },
    }),
    db.rankingRun.findMany({ where: { competitionSubjectId: { in: competitionSubjectIds }, status: "PUBLISHED" }, select: { competitionSubjectId: true } }),
  ]);
  const publishedIds = new Set(published.map((p) => p.competitionSubjectId));
  const purchased = new Set(
    (await db.eventEvaluationAccess.findMany({ where: { userId }, select: { competitionId: true } })).map((a) => a.competitionId),
  );
  for (const r of rows) {
    const type = r.registration.registrationType;
    const unlocked = r.registration.pembahasanUnlocks.some((u) => u.competitionSubjectId === r.competitionSubjectId);
    const via = type === "VIP" ? "VIP" : unlocked || purchased.has(r.registration.competitionId) ? "KEY" : null;
    const state: PembahasanState = !publishedIds.has(r.competitionSubjectId)
      ? "NOT_PUBLISHED"
      : !r.examSession || r.examSession.status === "IN_PROGRESS" || r.examSession.status === "VOID"
        ? "NOT_TAKEN"
        : via ? "OPEN" : "LOCKED";
    out.set(r.competitionSubjectId, { state, registrationType: type, via });
  }
  return out;
}

/** Pastikan peserta boleh membuka pembahasan mapel ini; kembalikan konteksnya. */
async function requireAccess(userId: string, competitionSubjectId: string) {
  const rs = await db.registrationSubject.findFirst({
    where: { competitionSubjectId, registration: { userId, status: "ACTIVE" } },
    select: {
      examSession: { select: { id: true, status: true, questionOrder: true } },
      registration: { select: { id: true, registrationType: true, competitionId: true, competition: { select: { eventType: true } }, pembahasanUnlocks: { where: { competitionSubjectId }, select: { id: true } } } },
    },
  });
  if (!rs) throw notFound("Pembahasan");
  // Try Out diumumkan lewat peringkat gabungan event, bukan ranking per mapel.
  const published = rs.registration.competition.eventType === "TRY_OUT"
    ? await db.tryoutRankingRun.findFirst({ where: { competitionId: rs.registration.competitionId, status: "PUBLISHED" }, select: { id: true } })
    : await db.rankingRun.findFirst({ where: { competitionSubjectId, status: "PUBLISHED" }, select: { id: true } });
  if (!published) throw invalidState("Pembahasan dibuka setelah hasil mapel ini diumumkan.");
  const open = rs.registration.registrationType === "VIP" || rs.registration.pembahasanUnlocks.length > 0
    || Boolean(await db.eventEvaluationAccess.findUnique({ where: { userId_competitionId: { userId, competitionId: rs.registration.competitionId } }, select: { id: true } }));
  if (!open) throw new AppError("FORBIDDEN", "Pembahasan untuk peserta Gratis dibuka dengan kunci pembahasan.");
  return { sessionId: rs.examSession?.id ?? null, via: rs.registration.registrationType === "VIP" ? ("VIP" as const) : ("KEY" as const) };
}

/** Persen peserta yang menjawab benar per soal: event IRT, hanya VIP atau pemilik akses evaluasi. */
async function correctRates(userId: string, competitionSubjectId: string) {
  const cs = await db.competitionSubject.findUnique({ where: { id: competitionSubjectId }, select: { competitionId: true, competition: { select: { scoringMethod: true } } } });
  if (cs?.competition.scoringMethod !== "IRT_2PL" || !(await hasEvaluationAccess(userId, cs.competitionId))) return new Map<number, number>();
  const run = await latestViableRun(competitionSubjectId);
  const items = run ? await db.irtItemParameter.findMany({ where: { runId: run.id, responses: { gt: 0 } }, select: { questionNumber: true, correct: true, responses: true } }) : [];
  return new Map(items.map((i) => [i.questionNumber, Math.round((i.correct / i.responses) * 100)]));
}

/** Isi pembahasan: soal sesuai urutan paket, kunci jawaban, jawaban peserta, dan penjelasan. */
export async function getPembahasan(userId: string, competitionSubjectId: string) {
  const access = await requireAccess(userId, competitionSubjectId);
  const rates = await correctRates(userId, competitionSubjectId);
  const [cs, entries, answers] = await Promise.all([
    db.competitionSubject.findUnique({
      where: { id: competitionSubjectId },
      select: { competition: { select: { name: true } }, subject: { select: { name: true, educationLevel: { select: { name: true } } } } },
    }),
    db.competitionSubjectQuestion.findMany({
      where: { competitionSubjectId },
      orderBy: { questionNumber: "asc" },
      select: {
        questionNumber: true,
        question: {
          select: {
            content: true,
            mediaFileKeys: true,
            explanation: true,
            isAnnulled: true,
            options: { orderBy: [{ sortOrder: "asc" }, { label: "asc" }], select: { id: true, label: true, content: true, mediaFileKey: true, isCorrect: true } },
          },
        },
      },
    }),
    access.sessionId
      ? db.examAnswer.findMany({ where: { examSessionId: access.sessionId }, select: { questionNumber: true, selectedOptionId: true } })
      : Promise.resolve([]),
  ]);
  if (!cs) throw notFound("Pembahasan");
  const mine = new Map(answers.map((a) => [a.questionNumber, a.selectedOptionId]));
  const media = (key: string) => `/api/pembahasan/${competitionSubjectId}/media?key=${encodeURIComponent(key)}`;
  const questions = entries.map((e) => {
    const chosen = mine.get(e.questionNumber) ?? null;
    const correct = e.question.options.find((o) => o.isCorrect) ?? null;
    return {
      number: e.questionNumber,
      correctRate: rates.get(e.questionNumber) ?? null,
      text: e.question.content,
      images: mediaKeysOf(e.question.mediaFileKeys).map(media),
      annulled: e.question.isAnnulled,
      explanation: e.question.explanation,
      result: !chosen ? ("EMPTY" as const) : correct && chosen === correct.id ? ("CORRECT" as const) : ("WRONG" as const),
      options: e.question.options.map((o) => ({
        label: o.label,
        text: o.content,
        image: o.mediaFileKey ? media(o.mediaFileKey) : null,
        isCorrect: o.isCorrect,
        isMine: o.id === chosen,
      })),
    };
  });
  return {
    event: cs.competition.name,
    subject: cs.subject.name,
    level: cs.subject.educationLevel.name,
    via: access.via,
    summary: {
      total: questions.length,
      correct: questions.filter((q) => q.result === "CORRECT").length,
      wrong: questions.filter((q) => q.result === "WRONG").length,
      empty: questions.filter((q) => q.result === "EMPTY").length,
    },
    questions,
  };
}

/** Gambar soal untuk halaman pembahasan: hanya bila peserta punya akses ke pembahasan mapel itu. */
export async function assertPembahasanMediaAccess(userId: string, competitionSubjectId: string, key: string) {
  await requireAccess(userId, competitionSubjectId);
  const entries = await db.competitionSubjectQuestion.findMany({
    where: { competitionSubjectId },
    select: { question: { select: { mediaFileKeys: true, options: { select: { mediaFileKey: true } } } } },
  });
  if (!entries.some((e) => questionMediaKeys(e.question).includes(key))) throw notFound("Gambar");
}

export const redeemSchema = z.object({
  competitionSubjectId: z.string().uuid(),
  code: z.string().trim().min(4, "Masukkan kunci pembahasan").max(40),
});

/** Peserta Gratis membuka pembahasan satu mapel dengan kunci. */
export async function redeemPembahasanKey(actor: Actor, raw: unknown) {
  const input = redeemSchema.parse(raw);
  const code = normalizeCode(input.code);
  return db.$transaction(async (tx) => {
    const rs = await tx.registrationSubject.findFirst({
      where: { competitionSubjectId: input.competitionSubjectId, registration: { userId: actor.id, status: "ACTIVE" } },
      select: { competitionSubject: { select: { competitionId: true } }, registration: { select: { id: true, registrationType: true } } },
    });
    if (!rs) throw notFound("Mapel");
    if (rs.registration.registrationType === "VIP") return { unlocked: true, already: true };
    const existing = await tx.pembahasanUnlock.findUnique({
      where: { registrationId_competitionSubjectId: { registrationId: rs.registration.id, competitionSubjectId: input.competitionSubjectId } },
      select: { id: true },
    });
    if (existing) return { unlocked: true, already: true };

    // Kunci baris kunci pembahasan agar pemakaian bersamaan tidak melampaui batas.
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM pembahasan_keys WHERE code = ${code} FOR UPDATE`;
    const invalid = new AppError("VALIDATION", "Kunci pembahasan tidak valid untuk mapel ini.");
    if (!locked.length) throw invalid;
    const key = await tx.pembahasanKey.findUniqueOrThrow({ where: { id: locked[0].id } });
    if (!key.isActive || key.competitionId !== rs.competitionSubject.competitionId) throw invalid;
    if (key.competitionSubjectId && key.competitionSubjectId !== input.competitionSubjectId) throw invalid;
    if (key.expiresAt && key.expiresAt < new Date()) throw new AppError("VALIDATION", "Kunci pembahasan sudah kedaluwarsa.");
    if (key.usedCount >= key.maxUses) throw new AppError("VALIDATION", "Kunci pembahasan sudah habis dipakai.");

    await tx.pembahasanKey.update({ where: { id: key.id }, data: { usedCount: { increment: 1 } } });
    const unlock = await tx.pembahasanUnlock.create({
      data: { registrationId: rs.registration.id, competitionSubjectId: input.competitionSubjectId, keyId: key.id },
    });
    await writeAudit(tx, { actor, action: "PEMBAHASAN.UNLOCK", entityType: "pembahasan_unlocks", entityId: unlock.id, after: { keyId: key.id, competitionSubjectId: input.competitionSubjectId } });
    return { unlocked: true, already: false };
  });
}

/* ------------------------------- Admin ---------------------------------- */

export const createKeysSchema = z.object({
  competitionId: z.string().uuid(),
  competitionSubjectId: z.string().uuid().nullish(),
  count: z.number().int().min(1).max(200).default(1),
  maxUses: z.number().int().min(1).max(100_000).default(1),
  label: z.string().trim().max(80).optional(),
  expiresAt: z.string().datetime().nullish(),
});

export async function createPembahasanKeys(actor: Actor, raw: unknown) {
  const input = createKeysSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const competition = await tx.competition.findUnique({ where: { id: input.competitionId }, select: { id: true } });
    if (!competition) throw notFound("Event");
    if (input.competitionSubjectId) {
      const cs = await tx.competitionSubject.findFirst({ where: { id: input.competitionSubjectId, competitionId: input.competitionId }, select: { id: true } });
      if (!cs) throw notFound("Mapel event");
    }
    const keys = [];
    for (let i = 0; i < input.count; i++) {
      keys.push(await tx.pembahasanKey.create({
        data: {
          competitionId: input.competitionId,
          competitionSubjectId: input.competitionSubjectId || null,
          code: `${CODE_PREFIX}${randomCode(8)}`,
          label: input.label || null,
          maxUses: input.maxUses,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          createdById: actor.id,
        },
        select: { id: true, code: true },
      }));
    }
    await writeAudit(tx, { actor, action: "PEMBAHASAN.KEY_CREATE", entityType: "competitions", entityId: input.competitionId, after: { count: keys.length, maxUses: input.maxUses, competitionSubjectId: input.competitionSubjectId ?? null } });
    return keys;
  });
}

export async function listPembahasanKeys(competitionId: string) {
  const [keys, subjects, explained] = await Promise.all([
    db.pembahasanKey.findMany({
      where: { competitionId },
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: {
        id: true, code: true, label: true, maxUses: true, usedCount: true, isActive: true, expiresAt: true, createdAt: true,
        competitionSubject: { select: { id: true, subject: { select: { name: true, educationLevel: { select: { name: true } } } } } },
      },
    }),
    db.competitionSubject.findMany({
      where: { competitionId },
      orderBy: { windowStartAt: "asc" },
      select: {
        id: true,
        subject: { select: { name: true, educationLevel: { select: { name: true } } } },
        rankingRuns: { where: { status: "PUBLISHED" }, select: { id: true }, take: 1 },
        _count: { select: { packageQuestions: true, pembahasanUnlocks: true } },
      },
    }),
    db.competitionSubjectQuestion.groupBy({
      by: ["competitionSubjectId"],
      where: { competitionSubject: { competitionId }, question: { explanation: { not: null } } },
      _count: { _all: true },
    }),
  ]);
  const explainedBy = new Map(explained.map((e) => [e.competitionSubjectId, e._count._all]));
  return {
    keys: keys.map((k) => ({
      id: k.id,
      code: k.code,
      label: k.label,
      maxUses: k.maxUses,
      usedCount: k.usedCount,
      isActive: k.isActive,
      expiresAt: k.expiresAt?.toISOString() ?? null,
      createdAt: k.createdAt.toISOString(),
      subject: k.competitionSubject ? `${k.competitionSubject.subject.name} · ${k.competitionSubject.subject.educationLevel.name}` : null,
    })),
    subjects: subjects.map((s) => ({
      id: s.id,
      name: `${s.subject.name} · ${s.subject.educationLevel.name}`,
      published: s.rankingRuns.length > 0,
      questions: s._count.packageQuestions,
      explained: explainedBy.get(s.id) ?? 0,
      unlocks: s._count.pembahasanUnlocks,
    })),
  };
}

export async function setPembahasanKeyActive(actor: Actor, keyId: string, isActive: boolean) {
  return db.$transaction(async (tx) => {
    const before = await tx.pembahasanKey.findUnique({ where: { id: keyId }, select: { isActive: true, competitionId: true } });
    if (!before) throw notFound("Kunci pembahasan");
    const row = await tx.pembahasanKey.update({ where: { id: keyId }, data: { isActive }, select: { id: true, isActive: true } });
    await writeAudit(tx, { actor, action: isActive ? "PEMBAHASAN.KEY_ACTIVATE" : "PEMBAHASAN.KEY_DEACTIVATE", entityType: "pembahasan_keys", entityId: keyId, before, after: row });
    return row;
  });
}
