import "server-only";
import { z } from "zod";
import type { Difficulty, Prisma, QuestionStatus } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { mediaKeysOf } from "@/lib/question-media";
import {
  FIXED_PACKAGE_SLOTS,
  FIXED_PACKAGE_TOTAL_QUESTIONS,
  QUESTION_BANK_LIST_LIMIT,
  groupAndSortQuestionsByDifficulty,
  pointsForDifficulty,
  summarizeBankPackageQuota,
} from "@/lib/question-package";
import { saveScoringRules } from "@/server/modules/competitions/service";
import { STATUS_FLOW, lockPackage, questionSchema, savePackage, validatePackage } from "./service";

/**
 * Query & aksi untuk halaman admin Bank Soal (UI-ADM-09) dan Kelola Soal (UI-ADM-10).
 * Aturan bisnis inti (simpan soal, status, paket, kunci) tetap di service.ts.
 */

type Role = Actor["role"];

/** Penyusun soal + staf. (Spesifikasi API: PANITIA idealnya tidak membaca isi soal; di sini diizinkan agar panitia bisa membantu input.) */
export const QUESTION_ROLES: Role[] = ["SUPER_ADMIN", "ADMIN", "EXAMINER"];
/** Kunci paket (API-QST-07): SUPER_ADMIN & PANITIA. */
export const PACKAGE_LOCK_ROLES: Role[] = ["SUPER_ADMIN", "ADMIN"];

const emptyDiff = () => ({ EASY: 0, MEDIUM: 0, HARD: 0, VERY_HARD: 0 }) as Record<Difficulty, number>;

/** Aturan skor standar: 1–9 Mudah (2 poin), 10–17 Sedang (3), 18–24 Sulit (4), 25–30 Sangat Sulit (5) = 100 poin. */
export const DEFAULT_SCORING = FIXED_PACKAGE_SLOTS.map((r) => ({
  difficulty: r.difficulty,
  numberFrom: r.numberFrom,
  numberTo: r.numberTo,
  points: r.points,
}));

const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

// ------------------------------------------------------------ BANK SOAL ----

/** Jenjang → mapel beserta hitungan soal per status & soal disetujui per tingkat. */
export async function getBankMeta() {
  const [levels, counts] = await Promise.all([
    db.educationLevel.findMany({
      orderBy: { sortOrder: "asc" },
      select: { id: true, code: true, name: true, isActive: true, subjects: { orderBy: { sortOrder: "asc" }, select: { id: true, code: true, name: true, isActive: true } } },
    }),
    db.question.groupBy({ by: ["subjectId", "status", "difficulty"], where: { isAnnulled: false }, _count: { _all: true } }),
  ]);
  const bySubject = new Map<string, { status: Record<QuestionStatus, number>; approved: Record<Difficulty, number> }>();
  for (const c of counts) {
    const entry = bySubject.get(c.subjectId) ?? { status: { DRAFT: 0, REVIEW: 0, APPROVED: 0, ARCHIVED: 0 }, approved: emptyDiff() };
    entry.status[c.status] += c._count._all;
    if (c.status === "APPROVED") entry.approved[c.difficulty] += c._count._all;
    bySubject.set(c.subjectId, entry);
  }
  return {
    levels: levels.map((l) => ({
      ...l,
      subjects: l.subjects.map((s) => {
        const counts = bySubject.get(s.id)?.status ?? { DRAFT: 0, REVIEW: 0, APPROVED: 0, ARCHIVED: 0 };
        const approved = bySubject.get(s.id)?.approved ?? emptyDiff();
        return {
          ...s,
          counts,
          approved,
          quota: summarizeBankPackageQuota(approved),
        };
      }),
    })),
  };
}

const bankFilterSchema = z.object({
  levelId: z.string().uuid().optional(),
  subjectId: z.string().uuid().optional(),
  archived: z.enum(["1", "0"]).optional(),
});

const questionInclude = {
  subject: { select: { id: true, name: true, educationLevel: { select: { id: true, name: true, code: true } } } },
  options: { orderBy: { sortOrder: "asc" as const }, select: { label: true, content: true, isCorrect: true, mediaFileKey: true } },
  packageEntries: {
    select: {
      questionNumber: true,
      competitionSubject: { select: { id: true, packageStatus: true, competition: { select: { name: true } } } },
    },
  },
} satisfies Prisma.QuestionInclude;

type QuestionRow = Prisma.QuestionGetPayload<{ include: typeof questionInclude }>;

function toQuestionDto(q: QuestionRow) {
  return {
    id: q.id,
    subjectId: q.subjectId,
    subjectName: q.subject.name,
    levelId: q.subject.educationLevel.id,
    levelName: q.subject.educationLevel.name,
    difficulty: q.difficulty,
    points: pointsForDifficulty(q.difficulty),
    status: q.status,
    version: q.version,
    content: q.content,
    mediaFileKeys: mediaKeysOf(q.mediaFileKeys),
    explanation: q.explanation,
    options: q.options,
    isAnnulled: q.isAnnulled,
    annulledReason: q.annulledReason,
    createdAt: q.createdAt.toISOString(),
    updatedAt: q.updatedAt.toISOString(),
    packages: q.packageEntries.map((e) => ({
      competitionSubjectId: e.competitionSubject.id,
      eventName: e.competitionSubject.competition.name,
      number: e.questionNumber,
      locked: e.competitionSubject.packageStatus === "LOCKED",
    })),
  };
}
export type QuestionDto = ReturnType<typeof toQuestionDto>;

/** Daftar soal untuk tabel bank (filter jenjang/mapel; dikelompokkan & diurutkan berdasarkan tingkat kesulitan). */
export async function listBank(raw: unknown = {}) {
  const f = bankFilterSchema.parse(raw);
  const where: Prisma.QuestionWhereInput = {
    ...(f.subjectId ? { subjectId: f.subjectId } : f.levelId ? { subject: { educationLevelId: f.levelId } } : {}),
    ...(f.archived === "1" ? {} : { status: { not: "ARCHIVED" } }),
  };
  const LIMIT = QUESTION_BANK_LIST_LIMIT;
  const [total, rows] = await Promise.all([
    db.question.count({ where }),
    db.question.findMany({ where, orderBy: [{ updatedAt: "desc" }], take: LIMIT, include: questionInclude }),
  ]);
  const sorted = groupAndSortQuestionsByDifficulty(rows.map(toQuestionDto));
  return { total, truncated: total > LIMIT, rows: sorted };
}

export async function getQuestion(id: string) {
  const q = await db.question.findUnique({ where: { id }, include: questionInclude });
  if (!q) throw notFound("Soal");
  return toQuestionDto(q);
}

const bulkStatusSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(QUESTION_BANK_LIST_LIMIT),
  status: z.enum(["DRAFT", "REVIEW", "APPROVED", "ARCHIVED"]),
});

/** Jalur status: langsung bila diizinkan STATUS_FLOW, atau DRAFT → REVIEW → APPROVED. */
function statusPath(from: QuestionStatus, to: QuestionStatus): QuestionStatus[] | null {
  if (from === to) return [];
  if (STATUS_FLOW[from].includes(to)) return [to];
  if (from === "DRAFT" && to === "APPROVED") return ["REVIEW", "APPROVED"];
  if (from === "ARCHIVED" && to === "REVIEW") return ["DRAFT", "REVIEW"];
  return null;
}

/** Ubah status banyak soal sekaligus (mis. setujui seluruh hasil impor). Tiap langkah dicatat di audit. */
export async function bulkChangeStatus(actor: Actor, raw: unknown) {
  const { ids, status } = bulkStatusSchema.parse(raw);
  return db.$transaction(
    async (tx) => {
      const rows = await tx.question.findMany({ where: { id: { in: ids } }, select: { id: true, status: true } });
      const skipped: { id: string; reason: string }[] = [];
      let changed = 0;
      for (const q of rows) {
        const path = statusPath(q.status, status);
        if (path === null) {
          skipped.push({ id: q.id, reason: `Soal ${q.status} tidak bisa diubah ke ${status}.` });
          continue;
        }
        if (!path.length) continue;
        let current = q.status;
        for (const next of path) {
          await writeAudit(tx, { actor, action: "QUESTION.STATUS", entityType: "questions", entityId: q.id, before: { status: current }, after: { status: next } });
          current = next;
        }
        await tx.question.update({ where: { id: q.id }, data: { status, updatedById: actor.id } });
        changed++;
      }
      const missing = ids.length - rows.length;
      return { changed, skipped, missing };
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}

const importSchema = z.object({
  levelId: z.string().uuid().optional(),
  subjectId: z.string().uuid(),
  dryRun: z.boolean().default(true),
  status: z.enum(["DRAFT", "REVIEW", "APPROVED"]).default("DRAFT"),
  rows: z.array(z.object({ line: z.number().int().min(1) }).passthrough()).min(1, "Tidak ada baris soal.").max(2000, "Maksimal 2.000 baris per impor."),
});

/**
 * Impor soal massal (API-QST-04). Tiap baris divalidasi dengan skema yang sama seperti
 * form; soal yang isinya sama persis dengan soal lain di mapel yang sama ditolak sebagai
 * duplikat, sehingga berkas yang sama aman diimpor ulang setelah diperbaiki.
 * dryRun=true hanya memeriksa. Saat impor, hanya baris valid yang disimpan.
 */
export async function importQuestions(actor: Actor, raw: unknown) {
  const input = importSchema.parse(raw);
  const subject = await db.subject.findUnique({
    where: { id: input.subjectId },
    select: { id: true, name: true, isActive: true, educationLevelId: true, educationLevel: { select: { name: true, isActive: true } } },
  });
  if (!subject) throw notFound("Mapel");
  if (!subject.educationLevel.isActive) {
    throw new AppError("VALIDATION", "Jenjang mata pelajaran sedang nonaktif dan tidak dapat dipilih.");
  }
  if (!subject.isActive) {
    throw new AppError("VALIDATION", "Mata pelajaran sedang nonaktif dan tidak dapat dipilih.");
  }
  if (input.levelId && subject.educationLevelId !== input.levelId) {
    throw new AppError("VALIDATION", "Mata pelajaran tidak sesuai dengan jenjang yang dipilih.");
  }

  const existing = await db.question.findMany({ where: { subjectId: input.subjectId, status: { not: "ARCHIVED" } }, select: { content: true } });
  const seen = new Set(existing.map((q) => normalize(q.content)));

  const errors: { line: number; message: string }[] = [];
  const valid: { line: number; data: z.infer<typeof questionSchema> }[] = [];
  for (const row of input.rows) {
    const { line, ...rest } = row;
    const parsed = questionSchema.safeParse({ ...rest, subjectId: input.subjectId });
    if (!parsed.success) {
      errors.push({ line, message: parsed.error.issues.map((i) => i.message).join("; ") });
      continue;
    }
    const key = normalize(parsed.data.content);
    if (seen.has(key)) {
      errors.push({ line, message: "Duplikat: soal dengan isi yang sama sudah ada di mapel ini." });
      continue;
    }
    seen.add(key);
    valid.push({ line, data: parsed.data });
  }

  const byDifficulty = emptyDiff();
  for (const v of valid) byDifficulty[v.data.difficulty]++;
  const summary = { subject: `${subject.name} · ${subject.educationLevel.name}`, total: input.rows.length, valid: valid.length, byDifficulty, errors };
  if (input.dryRun || !valid.length) return { ...summary, imported: 0 };

  const imported = await db.$transaction(
    async (tx) => {
      const ids: string[] = [];
      for (const v of valid) {
        const { options, ...q } = v.data;
        const created = await tx.question.create({
          data: {
            ...q,
            status: input.status,
            createdById: actor.id,
            updatedById: actor.id,
            options: { create: options.map((o, i) => ({ ...o, label: o.label.toUpperCase(), sortOrder: i })) },
          },
          select: { id: true },
        });
        ids.push(created.id);
      }
      await writeAudit(tx, {
        actor,
        action: "QUESTION.IMPORT",
        entityType: "subjects",
        entityId: input.subjectId,
        after: { count: ids.length, status: input.status, byDifficulty, questionIds: ids },
      });
      return ids.length;
    },
    { timeout: 180_000, maxWait: 10_000 },
  );
  return { ...summary, imported };
}

// ------------------------------------------------------------ PAKET SOAL ----

/** Semua event (kecuali arsip) beserta kesiapan paket tiap jadwal mapel. */
export async function listPackages() {
  const [competitions, approved] = await Promise.all([
    db.competition.findMany({
      where: { status: { not: "ARCHIVED" }, eventType: "REGULER" },
      orderBy: [{ eventStartAt: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        scoringRules: { select: { id: true } },
        subjects: {
          orderBy: [{ windowStartAt: "asc" }],
          select: {
            id: true,
            subjectId: true,
            windowStartAt: true,
            questionCount: true,
            packageStatus: true,
            lockedAt: true,
            subject: { select: { name: true, educationLevel: { select: { name: true, sortOrder: true } } } },
            _count: { select: { packageQuestions: true } },
          },
        },
      },
    }),
    db.question.groupBy({ by: ["subjectId", "difficulty"], where: { status: "APPROVED", isAnnulled: false }, _count: { _all: true } }),
  ]);
  const pool = new Map<string, Record<Difficulty, number>>();
  for (const a of approved) {
    const e = pool.get(a.subjectId) ?? emptyDiff();
    e[a.difficulty] = a._count._all;
    pool.set(a.subjectId, e);
  }
  return {
    events: competitions.map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      isDemo: c.slug.startsWith("demo-"),
      hasScoringRules: c.scoringRules.length > 0,
      subjects: c.subjects.map((s) => ({
        id: s.id,
        subjectId: s.subjectId,
        subjectName: s.subject.name,
        levelName: s.subject.educationLevel.name,
        levelOrder: s.subject.educationLevel.sortOrder,
        windowStartAt: s.windowStartAt.toISOString(),
        questionCount: s.questionCount,
        packageStatus: s.packageStatus,
        lockedAt: s.lockedAt?.toISOString() ?? null,
        filled: s._count.packageQuestions,
        pool: pool.get(s.subjectId) ?? emptyDiff(),
      })),
    })),
  };
}

/** Detail satu paket: aturan skor, isi nomor, dan kumpulan soal disetujui untuk mapel tsb. */
export async function getPackage(competitionSubjectId: string) {
  const cs = await db.competitionSubject.findUnique({
    where: { id: competitionSubjectId },
    select: {
      id: true,
      competitionId: true,
      subjectId: true,
      windowStartAt: true,
      questionCount: true,
      packageStatus: true,
      lockedAt: true,
      competition: { select: { name: true, status: true, scoringRules: { orderBy: { numberFrom: "asc" }, select: { difficulty: true, numberFrom: true, numberTo: true, points: true, lockedAt: true } } } },
      subject: { select: { name: true, educationLevel: { select: { name: true } } } },
      packageQuestions: { orderBy: { questionNumber: "asc" }, select: { questionNumber: true, questionId: true, pointsSnapshot: true, difficultySnapshot: true } },
    },
  });
  if (!cs) throw notFound("Jadwal mapel");

  const entryIds = cs.packageQuestions.map((p) => p.questionId);
  const questions = await db.question.findMany({
    where: { OR: [{ subjectId: cs.subjectId, status: "APPROVED", isAnnulled: false }, { id: { in: entryIds } }] },
    orderBy: [{ createdAt: "asc" }],
    include: questionInclude,
  });

  return {
    id: cs.id,
    competitionId: cs.competitionId,
    eventName: cs.competition.name,
    eventStatus: cs.competition.status,
    subjectId: cs.subjectId,
    subjectName: cs.subject.name,
    levelName: cs.subject.educationLevel.name,
    windowStartAt: cs.windowStartAt.toISOString(),
    questionCount: cs.questionCount,
    packageStatus: cs.packageStatus,
    lockedAt: cs.lockedAt?.toISOString() ?? null,
    rules:
      cs.packageStatus === "LOCKED" && cs.competition.scoringRules.length > 0
        ? cs.competition.scoringRules.map((r) => ({ ...r, lockedAt: r.lockedAt?.toISOString() ?? null }))
        : FIXED_PACKAGE_SLOTS.map((r) => ({
            difficulty: r.difficulty,
            numberFrom: r.numberFrom,
            numberTo: r.numberTo,
            points: r.points,
            lockedAt: null as string | null,
          })),
    entries: cs.packageQuestions.map((p) => ({ number: p.questionNumber, questionId: p.questionId, points: p.pointsSnapshot, difficulty: p.difficultySnapshot })),
    questions: questions.map(toQuestionDto),
  };
}

const packageItemsSchema = z.object({
  items: z.array(z.object({ questionNumber: z.number().int().min(1), questionId: z.string().uuid() })).max(200),
});

/** Simpan susunan paket (API-QST-05). Boleh sebagian (draf); kelengkapan dicek saat validasi. */
export async function savePackageItems(actor: Actor, competitionSubjectId: string, raw: unknown) {
  const { items } = packageItemsSchema.parse(raw);
  const numbers = new Set<number>();
  const qids = new Map<string, number>();
  for (const it of items) {
    if (numbers.has(it.questionNumber)) throw new AppError("VALIDATION", `Nomor ${it.questionNumber} terisi dua kali.`);
    numbers.add(it.questionNumber);
    const dup = qids.get(it.questionId);
    if (dup) throw new AppError("VALIDATION", `Soal yang sama dipakai di nomor ${dup} dan ${it.questionNumber}.`);
    qids.set(it.questionId, it.questionNumber);
  }
  if (items.length) return savePackage(actor, competitionSubjectId, items);

  return db.$transaction(async (tx) => {
    const cs = await tx.competitionSubject.findUnique({ where: { id: competitionSubjectId }, select: { packageStatus: true } });
    if (!cs) throw notFound("Jadwal mapel");
    if (cs.packageStatus === "LOCKED") throw invalidState("Paket soal sudah dikunci.");
    const removed = await tx.competitionSubjectQuestion.deleteMany({ where: { competitionSubjectId } });
    await tx.competitionSubject.update({ where: { id: competitionSubjectId }, data: { packageStatus: "DRAFT" } });
    await writeAudit(tx, { actor, action: "PACKAGE.SAVE", entityType: "competition_subjects", entityId: competitionSubjectId, after: { count: 0, removed: removed.count } });
    return { count: 0 };
  });
}

/** Validasi (API-QST-06) + cek soal dianulir. Paket valid ditandai VALIDATED; tidak valid kembali DRAFT. */
export async function validatePackageAndMark(competitionSubjectId: string) {
  const check = await validatePackage(competitionSubjectId);
  const annulled = await db.competitionSubjectQuestion.findMany({
    where: { competitionSubjectId, question: { isAnnulled: true } },
    select: { questionNumber: true },
  });
  const problems = [...check.problems, ...annulled.map((a) => `Nomor ${a.questionNumber}: soal sudah dianulir`)];
  const valid = problems.length === 0;
  const cs = await db.competitionSubject.findUniqueOrThrow({ where: { id: competitionSubjectId }, select: { packageStatus: true } });
  let packageStatus = cs.packageStatus;
  if (cs.packageStatus !== "LOCKED") {
    packageStatus = valid ? "VALIDATED" : "DRAFT";
    if (packageStatus !== cs.packageStatus) await db.competitionSubject.update({ where: { id: competitionSubjectId }, data: { packageStatus } });
  }
  return { ...check, valid, problems, packageStatus };
}

/** Kunci paket (API-QST-07). Sudah terkunci → dikembalikan apa adanya (idempoten). */
export async function lockPackageChecked(actor: Actor, competitionSubjectId: string, reason: string) {
  if (reason.trim().length < 5) throw new AppError("VALIDATION", "Alasan penguncian minimal 5 karakter.");
  const cs = await db.competitionSubject.findUnique({ where: { id: competitionSubjectId }, select: { packageStatus: true } });
  if (!cs) throw notFound("Jadwal mapel");
  if (cs.packageStatus === "LOCKED") return { packageStatus: "LOCKED" as const, alreadyLocked: true };
  const check = await validatePackageAndMark(competitionSubjectId);
  if (!check.valid) throw new AppError("VALIDATION", `Paket belum valid: ${check.problems.slice(0, 3).join("; ")}${check.problems.length > 3 ? ` (+${check.problems.length - 3} lainnya)` : ""}`);
  const locked = await lockPackage(actor, competitionSubjectId, reason.trim());
  return { packageStatus: locked.packageStatus, alreadyLocked: false, maxPoints: check.maxPoints };
}

/** Buka kunci paket: khusus Super Admin. */
export const PACKAGE_UNLOCK_ROLES: Role[] = ["SUPER_ADMIN"];

/**
 * Buka kunci paket (PACKAGE.UNLOCK), wajib alasan. Ditolak bila sudah ada sesi ujian,
 * hasil, ranking, atau sertifikat untuk jadwal mapel ini. Aturan skor event ikut dibuka
 * hanya bila tidak ada lagi paket lain yang terkunci di event yang sama.
 */
export async function unlockPackageChecked(actor: Actor, competitionSubjectId: string, reason: string) {
  if (reason.trim().length < 5) throw new AppError("VALIDATION", "Alasan buka kunci minimal 5 karakter.");
  await db.$transaction(async (tx) => {
    // Kunci baris jadwal mapel selama pengecekan agar status tidak berubah di tengah jalan.
    const [row] = await tx.$queryRaw<{ package_status: string; competition_id: string; locked_at: Date | null }[]>`
      SELECT package_status::text, competition_id, locked_at FROM competition_subjects WHERE id = ${competitionSubjectId}::uuid FOR UPDATE`;
    if (!row) throw notFound("Jadwal mapel");
    if (row.package_status !== "LOCKED") throw invalidState("Paket ini tidak sedang terkunci.");
    const [sessions, rankingRuns, certificates] = await Promise.all([
      tx.examSession.count({ where: { competitionSubjectId } }),
      tx.rankingRun.count({ where: { competitionSubjectId } }),
      tx.certificate.count({ where: { competitionSubjectId } }),
    ]);
    if (sessions > 0) throw invalidState(`Paket tidak bisa dibuka: ${sessions} peserta sudah memulai ujian mapel ini.`);
    if (rankingRuns > 0 || certificates > 0) throw invalidState("Paket tidak bisa dibuka: hasil, ranking, atau sertifikat mapel ini sudah ada.");

    await tx.competitionSubject.update({ where: { id: competitionSubjectId }, data: { packageStatus: "VALIDATED", lockedAt: null } });
    const otherLocked = await tx.competitionSubject.count({ where: { competitionId: row.competition_id, packageStatus: "LOCKED" } });
    const rulesUnlocked = otherLocked === 0 ? (await tx.scoringRule.updateMany({ where: { competitionId: row.competition_id, lockedAt: { not: null } }, data: { lockedAt: null } })).count : 0;
    await writeAudit(tx, {
      actor,
      action: "PACKAGE.UNLOCK",
      entityType: "competition_subjects",
      entityId: competitionSubjectId,
      before: { packageStatus: "LOCKED", lockedAt: row.locked_at },
      after: { packageStatus: "VALIDATED", scoringRulesUnlocked: rulesUnlocked > 0 },
      reason: reason.trim(),
    });
  });
  // Status akhir mengikuti validasi terbaru (mis. soal yang sudah dianulir → DRAFT).
  const check = await validatePackageAndMark(competitionSubjectId);
  return { packageStatus: check.packageStatus, valid: check.valid };
}

/** Pasang atau selaraskan aturan skor standar 30 soal (100 poin) untuk event yang belum dikunci. */
export async function applyDefaultScoring(actor: Actor, competitionSubjectId: string) {
  const cs = await db.competitionSubject.findUnique({ where: { id: competitionSubjectId }, select: { competitionId: true } });
  if (!cs) throw notFound("Jadwal mapel");
  const [lockedRules, subjects] = await Promise.all([
    db.scoringRule.count({ where: { competitionId: cs.competitionId, lockedAt: { not: null } } }),
    db.competitionSubject.findMany({ where: { competitionId: cs.competitionId }, select: { questionCount: true } }),
  ]);
  if (lockedRules) throw invalidState("Aturan skor event ini sudah dikunci bersama paket soal.");
  const odd = subjects.find((s) => s.questionCount !== FIXED_PACKAGE_TOTAL_QUESTIONS);
  if (odd) throw invalidState(`Aturan standar hanya untuk paket ${FIXED_PACKAGE_TOTAL_QUESTIONS} soal; ada jadwal mapel dengan jumlah soal berbeda.`);
  return saveScoringRules(actor, cs.competitionId, DEFAULT_SCORING.map((r) => ({ ...r })), FIXED_PACKAGE_TOTAL_QUESTIONS);
}

