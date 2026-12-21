import "server-only";
import { z } from "zod";
import type { Prisma, QuestionStatus } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { QUESTION_MEDIA_KEY_RE, QUESTION_MEDIA_MAX_STEM } from "@/lib/question-media";
import {
  DIFFICULTY_LABEL,
  FIXED_PACKAGE_SLOTS,
  FIXED_PACKAGE_TOTAL_QUESTIONS,
  expectedDifficultyForNumber,
  pointsForDifficulty,
  ruleForQuestionNumber,
  validatePackageComposition,
} from "@/lib/question-package";
import { cleanupQuestionMedia, questionMediaKeys } from "./media";

/** M-08 Bank soal (UI-ADM-09/10) & paket soal per event-mapel. */

export const questionSchema = z
  .object({
    levelId: z.string().uuid().optional(),
    subjectId: z.string().uuid(),
    difficulty: z.enum(["EASY", "MEDIUM", "HARD", "VERY_HARD"]),
    content: z.string().trim().min(5, "Isi soal terlalu pendek").max(10000),
    explanation: z.string().trim().max(10000).optional(),
    /** Gambar batang soal (maks. 3). Kunci dari POST /api/admin/questions/media. */
    mediaFileKeys: z
      .array(z.string().regex(QUESTION_MEDIA_KEY_RE, "Gambar soal tidak valid"))
      .max(QUESTION_MEDIA_MAX_STEM, `Maksimal ${QUESTION_MEDIA_MAX_STEM} gambar per soal`)
      .refine((keys) => new Set(keys).size === keys.length, "Gambar soal tidak boleh dobel")
      .optional(),
    options: z
      .array(
        z.object({
          label: z.string().trim().min(1).max(2),
          content: z.string().trim().min(1, "Opsi tidak boleh kosong").max(2000),
          isCorrect: z.boolean(),
          mediaFileKey: z.string().regex(QUESTION_MEDIA_KEY_RE, "Gambar opsi tidak valid").nullish(),
        }),
      )
      .min(2, "Minimal 2 opsi")
      .max(6),
  })
  .refine((q) => q.options.filter((o) => o.isCorrect).length === 1, {
    path: ["options"],
    message: "Harus ada tepat satu jawaban benar",
  })
  .refine((q) => new Set(q.options.map((o) => o.label.toUpperCase())).size === q.options.length, {
    path: ["options"],
    message: "Label opsi tidak boleh sama",
  });

/**
 * Simpan soal. Soal yang sudah masuk paket terkunci tidak diubah di tempat:
 * dibuat versi baru (parent_question_id) agar ujian yang berjalan tidak berubah.
 */
export async function saveQuestion(actor: Actor, raw: unknown, id?: string) {
  const { options, levelId, ...q } = questionSchema.parse(raw);
  const optionRows = options.map((o, i) => ({ ...o, mediaFileKey: o.mediaFileKey ?? null, label: o.label.toUpperCase(), sortOrder: i }));
  let replacedMedia: string[] = [];

  const saved = await db.$transaction(async (tx) => {
    const subject = await tx.subject.findUnique({
      where: { id: q.subjectId },
      select: { id: true, isActive: true, educationLevelId: true, educationLevel: { select: { isActive: true } } },
    });
    if (!subject) throw new AppError("VALIDATION", "Mata pelajaran tidak ditemukan.");
    if (!subject.educationLevel.isActive) {
      throw new AppError("VALIDATION", "Jenjang mata pelajaran sedang nonaktif dan tidak dapat dipilih.");
    }
    if (!subject.isActive) {
      throw new AppError("VALIDATION", "Mata pelajaran sedang nonaktif dan tidak dapat dipilih.");
    }
    if (levelId && subject.educationLevelId !== levelId) {
      throw new AppError("VALIDATION", "Mata pelajaran tidak sesuai dengan jenjang yang dipilih.");
    }

    if (!id) {
      const created = await tx.question.create({
        data: { ...q, createdById: actor.id, updatedById: actor.id, options: { create: optionRows } },
      });
      await writeAudit(tx, { actor, action: "QUESTION.CREATE", entityType: "questions", entityId: created.id, after: { subjectId: q.subjectId, difficulty: q.difficulty } });
      return created;
    }

    const existing = await tx.question.findUnique({
      where: { id },
      include: { packageEntries: { include: { competitionSubject: true } }, options: { select: { mediaFileKey: true } } },
    });
    if (!existing) throw notFound("Soal");
    const usedInLockedPackage = existing.packageEntries.some((e) => e.competitionSubject.packageStatus === "LOCKED");

    if (usedInLockedPackage) {
      const next = await tx.question.create({
        data: {
          ...q,
          version: existing.version + 1,
          parentQuestionId: existing.id,
          createdById: actor.id,
          updatedById: actor.id,
          options: { create: optionRows },
        },
      });
      // Paket terkunci tetap menunjuk versi lama; pembahasan tidak memengaruhi nilai, jadi ikut disalin
      // agar koreksi pembahasan langsung tampil di halaman Pembahasan peserta.
      await tx.question.update({ where: { id: existing.id }, data: { status: "ARCHIVED", explanation: q.explanation ?? null, updatedById: actor.id } });
      await writeAudit(tx, { actor, action: "QUESTION.NEW_VERSION", entityType: "questions", entityId: next.id, before: { id: existing.id, version: existing.version }, after: { version: next.version } });
      return next;
    }

    // Hanya di cabang ubah-di-tempat gambar lama bisa jadi yatim (versi lama di atas tetap memakainya).
    replacedMedia = questionMediaKeys(existing);
    await tx.questionOption.deleteMany({ where: { questionId: id } });
    const updated = await tx.question.update({
      where: { id },
      data: { ...q, status: existing.status === "APPROVED" ? "REVIEW" : existing.status, updatedById: actor.id, options: { create: optionRows } },
    });
    await writeAudit(tx, {
      actor,
      action: "QUESTION.UPDATE",
      entityType: "questions",
      entityId: id,
      before: { content: existing.content, media: replacedMedia },
      after: { content: updated.content, media: questionMediaKeys({ mediaFileKeys: updated.mediaFileKeys, options: optionRows }) },
    });
    return updated;
  });
  // Berkas yang tidak lagi dipakai soal mana pun dibersihkan setelah transaksi sukses.
  if (replacedMedia.length) await cleanupQuestionMedia(replacedMedia);
  return saved;
}

export const STATUS_FLOW: Record<QuestionStatus, QuestionStatus[]> = {
  DRAFT: ["REVIEW", "ARCHIVED"],
  REVIEW: ["APPROVED", "DRAFT", "ARCHIVED"],
  APPROVED: ["ARCHIVED", "REVIEW"],
  ARCHIVED: ["DRAFT"],
};

export async function changeQuestionStatus(actor: Actor, id: string, next: QuestionStatus) {
  return db.$transaction(async (tx) => {
    const q = await tx.question.findUnique({ where: { id } });
    if (!q) throw notFound("Soal");
    if (!STATUS_FLOW[q.status].includes(next)) throw invalidState(`Soal ${q.status} tidak bisa diubah ke ${next}.`);
    const row = await tx.question.update({ where: { id }, data: { status: next, updatedById: actor.id } });
    await writeAudit(tx, { actor, action: "QUESTION.STATUS", entityType: "questions", entityId: id, before: { status: q.status }, after: { status: next } });
    return row;
  });
}

/** Anulir soal bermasalah setelah ujian (F-051, DEC-23). Rescore dilakukan di modul scoring. */
export async function annulQuestion(actor: Actor, id: string, reason: string) {
  if (actor.role !== "SUPER_ADMIN") throw new AppError("FORBIDDEN", "Hanya Super Admin yang boleh menganulir soal.");
  if (reason.trim().length < 10) throw new AppError("VALIDATION", "Alasan anulir minimal 10 karakter.");
  return db.$transaction(async (tx) => {
    const row = await tx.question.update({ where: { id }, data: { isAnnulled: true, annulledReason: reason, updatedById: actor.id } });
    await writeAudit(tx, { actor, action: "QUESTION.ANNUL", entityType: "questions", entityId: id, after: { isAnnulled: true }, reason });
    return row;
  });
}

export const questionListSchema = z.object({
  subjectId: z.string().uuid().optional(),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD", "VERY_HARD"]).optional(),
  status: z.enum(["DRAFT", "REVIEW", "APPROVED", "ARCHIVED"]).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});

export async function listQuestions(raw: unknown) {
  const f = questionListSchema.parse(raw);
  const where: Prisma.QuestionWhereInput = {
    ...(f.subjectId ? { subjectId: f.subjectId } : {}),
    ...(f.difficulty ? { difficulty: f.difficulty } : {}),
    ...(f.status ? { status: f.status } : { status: { not: "ARCHIVED" } }),
    ...(f.q ? { content: { contains: f.q, mode: "insensitive" } } : {}),
  };
  const [total, rows] = await db.$transaction([
    db.question.count({ where }),
    db.question.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
      include: { subject: { include: { educationLevel: true } }, options: { orderBy: { sortOrder: "asc" } } },
    }),
  ]);
  return { total, page: f.page, pageSize: f.pageSize, rows };
}

// ------------------------------------------------------------ PAKET SOAL ----

export const packageSchema = z.array(z.object({ questionNumber: z.number().int().min(1), questionId: z.string().uuid() })).min(1);

/** Susun paket: nomor 1..30 → soal. Pembagian nomor & bobot otomatis mengikuti aturan tetap (9/8/7/6, total 100 poin). */
export async function savePackage(actor: Actor, competitionSubjectId: string, raw: unknown) {
  const entries = packageSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const cs = await tx.competitionSubject.findUnique({ where: { id: competitionSubjectId } });
    if (!cs) throw notFound("Jadwal mapel");
    if (cs.packageStatus === "LOCKED") throw invalidState("Paket soal sudah dikunci.");
    if (cs.questionCount !== FIXED_PACKAGE_TOTAL_QUESTIONS) {
      throw invalidState(`Jumlah soal paket harus tepat ${FIXED_PACKAGE_TOTAL_QUESTIONS}.`);
    }

    const seenNumbers = new Set<number>();
    const seenQuestions = new Map<string, number>();
    for (const e of entries) {
      if (seenNumbers.has(e.questionNumber)) {
        throw new AppError("VALIDATION", `Nomor ${e.questionNumber} terisi dua kali.`);
      }
      seenNumbers.add(e.questionNumber);
      const dupNumber = seenQuestions.get(e.questionId);
      if (dupNumber !== undefined) {
        throw new AppError("VALIDATION", `Soal yang sama dipakai di nomor ${dupNumber} dan ${e.questionNumber}.`);
      }
      seenQuestions.set(e.questionId, e.questionNumber);
    }

    const questions = await tx.question.findMany({ where: { id: { in: entries.map((e) => e.questionId) } } });
    const qById = new Map(questions.map((q) => [q.id, q]));

    const rows = entries.map((e) => {
      const q = qById.get(e.questionId);
      if (!q) throw new AppError("VALIDATION", `Soal nomor ${e.questionNumber} tidak ditemukan.`);
      if (e.questionNumber < 1 || e.questionNumber > FIXED_PACKAGE_TOTAL_QUESTIONS) {
        throw new AppError("VALIDATION", `Nomor ${e.questionNumber} di luar rentang 1–${FIXED_PACKAGE_TOTAL_QUESTIONS}.`);
      }
      if (q.subjectId !== cs.subjectId) {
        throw new AppError("VALIDATION", `Nomor ${e.questionNumber}: soal berasal dari mata pelajaran lain.`);
      }
      const rule = ruleForQuestionNumber(e.questionNumber);
      if (!rule) throw new AppError("VALIDATION", `Nomor ${e.questionNumber} tidak masuk rentang aturan skor.`);
      if (q.difficulty !== rule.difficulty) {
        throw new AppError(
          "VALIDATION",
          `Nomor ${e.questionNumber} harus bertingkat ${DIFFICULTY_LABEL[rule.difficulty]}, bukan ${DIFFICULTY_LABEL[q.difficulty]}.`,
        );
      }
      return {
        competitionSubjectId,
        questionNumber: e.questionNumber,
        questionId: q.id,
        difficultySnapshot: q.difficulty,
        pointsSnapshot: pointsForDifficulty(rule.difficulty),
      };
    });

    // Pastikan scoring_rules event (bila belum terkunci) selaras dengan aturan tetap 100 poin.
    const lockedRules = await tx.scoringRule.count({ where: { competitionId: cs.competitionId, lockedAt: { not: null } } });
    if (lockedRules === 0) {
      await tx.scoringRule.deleteMany({ where: { competitionId: cs.competitionId } });
      await tx.scoringRule.createMany({
        data: FIXED_PACKAGE_SLOTS.map((r) => ({
          competitionId: cs.competitionId,
          difficulty: r.difficulty,
          numberFrom: r.numberFrom,
          numberTo: r.numberTo,
          questionCount: r.count,
          points: r.points,
        })),
      });
    }

    await tx.competitionSubjectQuestion.deleteMany({ where: { competitionSubjectId } });
    await tx.competitionSubjectQuestion.createMany({ data: rows });
    await tx.competitionSubject.update({ where: { id: competitionSubjectId }, data: { packageStatus: "DRAFT" } });
    await writeAudit(tx, { actor, action: "PACKAGE.SAVE", entityType: "competition_subjects", entityId: competitionSubjectId, after: { count: rows.length } });
    return { count: rows.length };
  });
}

/** Validasi paket (DV-08): tepat 30 nomor (9/8/7/6), soal APPROVED, mapel sama, tanpa duplikat, total 100 poin. */
export async function validatePackage(competitionSubjectId: string) {
  const cs = await db.competitionSubject.findUnique({
    where: { id: competitionSubjectId },
    include: { packageQuestions: { include: { question: true }, orderBy: { questionNumber: "asc" } } },
  });
  if (!cs) throw notFound("Jadwal mapel");

  return validatePackageComposition(
    cs.packageQuestions.map((p) => ({
      questionNumber: p.questionNumber,
      questionId: p.questionId,
      subjectId: p.question.subjectId,
      expectedSubjectId: cs.subjectId,
      status: p.question.status,
      difficulty: p.question.difficulty,
      isAnnulled: p.question.isAnnulled,
      pointsSnapshot: p.pointsSnapshot,
    })),
    cs.questionCount,
  );
}

/** Kunci paket (API-QST-07): setelah ini soal & poin tidak berubah untuk ujian. */
export async function lockPackage(actor: Actor, competitionSubjectId: string, reason: string) {
  const check = await validatePackage(competitionSubjectId);
  if (!check.valid) throw new AppError("VALIDATION", `Paket belum valid: ${check.problems.slice(0, 3).join("; ")}`);
  return db.$transaction(async (tx) => {
    const lockedRules = await tx.scoringRule.count({ where: { competitionId: (await tx.competitionSubject.findUniqueOrThrow({ where: { id: competitionSubjectId }, select: { competitionId: true } })).competitionId, lockedAt: { not: null } } });
    const cs = await tx.competitionSubject.update({
      where: { id: competitionSubjectId },
      data: { packageStatus: "LOCKED", lockedAt: new Date() },
    });
    if (lockedRules === 0) {
      await tx.scoringRule.deleteMany({ where: { competitionId: cs.competitionId } });
      await tx.scoringRule.createMany({
        data: FIXED_PACKAGE_SLOTS.map((r) => ({
          competitionId: cs.competitionId,
          difficulty: r.difficulty,
          numberFrom: r.numberFrom,
          numberTo: r.numberTo,
          questionCount: r.count,
          points: r.points,
          lockedAt: new Date(),
        })),
      });
    } else {
      await tx.scoringRule.updateMany({ where: { competitionId: cs.competitionId, lockedAt: null }, data: { lockedAt: new Date() } });
    }
    await writeAudit(tx, { actor, action: "PACKAGE.LOCK", entityType: "competition_subjects", entityId: competitionSubjectId, after: { maxPoints: check.maxPoints }, reason });
    return cs;
  });
}

export { DIFFICULTY_LABEL, expectedDifficultyForNumber };
