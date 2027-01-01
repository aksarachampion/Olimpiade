import "server-only";
import { z } from "zod";
import type { Actor } from "@/server/auth/session";
import { db, type Tx } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { pointsForDifficulty } from "@/lib/question-package";
import { TRYOUT_LEVEL_CODE, TRYOUT_SUBTESTS } from "@/lib/tryout";

/**
 * Paket soal Try Out. Soal tetap berasal dari Bank Soal: tiap subtes adalah satu mapel
 * jenjang SMA bertanda `tryoutSubtest`, sehingga admin menginput soal seperti biasa.
 * Saat paket dipakai event, isinya disalin ke competition_subject_questions dan dikunci
 * (snapshot: soal yang diedit setelah itu menjadi versi baru).
 */

/** Buat tujuh mapel subtes di jenjang SMA bila belum ada. */
export async function ensureTryoutSubjects(client: Tx | typeof db = db) {
  const level = await client.educationLevel.findFirst({ where: { code: TRYOUT_LEVEL_CODE }, select: { id: true } });
  if (!level) throw invalidState("Jenjang SMA belum ada di data master.");
  const existing = await client.subject.findMany({ where: { tryoutSubtest: { not: null } }, select: { id: true, tryoutSubtest: true, name: true } });
  const bySubtest = new Map(existing.map((s) => [s.tryoutSubtest!, s]));
  for (const subtest of TRYOUT_SUBTESTS) {
    if (bySubtest.has(subtest.order)) continue;
    const created = await client.subject.create({
      data: {
        educationLevelId: level.id,
        code: subtest.code,
        name: `TO · ${subtest.name}`,
        sortOrder: 900 + subtest.order,
        tryoutSubtest: subtest.order,
      },
      select: { id: true, tryoutSubtest: true, name: true },
    });
    bySubtest.set(subtest.order, created);
  }
  return TRYOUT_SUBTESTS.map((s) => ({ ...s, subjectId: bySubtest.get(s.order)!.id, subjectName: bySubtest.get(s.order)!.name }));
}

export async function listTryoutPackages() {
  const subtests = await ensureTryoutSubjects();
  const [packages, pool] = await Promise.all([
    db.tryoutPackage.findMany({
      orderBy: { name: "asc" },
      include: {
        questions: { orderBy: [{ subtest: "asc" }, { number: "asc" }], select: { subtest: true, questionId: true } },
        _count: { select: { competitions: true } },
      },
    }),
    db.question.findMany({
      where: { subjectId: { in: subtests.map((s) => s.subjectId) }, status: "APPROVED", isAnnulled: false },
      orderBy: { createdAt: "asc" },
      select: { id: true, subjectId: true, content: true, difficulty: true },
    }),
  ]);
  return {
    subtests: subtests.map((s) => ({
      order: s.order,
      name: s.name,
      subjectName: s.subjectName,
      questions: s.questions,
      seconds: s.seconds,
      pool: pool.filter((q) => q.subjectId === s.subjectId).map((q) => ({ id: q.id, content: q.content.slice(0, 160), difficulty: q.difficulty })),
    })),
    packages: packages.map((p) => ({
      id: p.id,
      name: p.name,
      eventCount: p._count.competitions,
      subtests: subtests.map((s) => p.questions.filter((q) => q.subtest === s.order).map((q) => q.questionId)),
    })),
  };
}

export const packageSaveSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Nama paket minimal 2 karakter").max(60),
  /** Tujuh daftar id soal, urut subtes. Boleh belum lengkap (draf). */
  subtests: z.array(z.array(z.string().uuid()).max(60)).length(TRYOUT_SUBTESTS.length),
});

export async function saveTryoutPackage(actor: Actor, raw: unknown) {
  const input = packageSaveSchema.parse(raw);
  const subtests = await ensureTryoutSubjects();
  const ids = input.subtests.flat();
  if (new Set(ids).size !== ids.length) throw new AppError("VALIDATION", "Soal yang sama tidak boleh dipakai dua kali dalam satu paket.");
  const questions = await db.question.findMany({ where: { id: { in: ids } }, select: { id: true, subjectId: true, status: true, isAnnulled: true } });
  const byId = new Map(questions.map((q) => [q.id, q]));
  input.subtests.forEach((list, i) => {
    const subtest = subtests[i]!;
    if (list.length > subtest.questions) throw new AppError("VALIDATION", `${subtest.name}: maksimal ${subtest.questions} soal.`);
    for (const id of list) {
      const q = byId.get(id);
      if (!q || q.subjectId !== subtest.subjectId) throw new AppError("VALIDATION", `${subtest.name}: ada soal dari mapel lain.`);
      if (q.status !== "APPROVED" || q.isAnnulled) throw new AppError("VALIDATION", `${subtest.name}: ada soal yang belum disetujui atau dianulir.`);
    }
  });

  return db.$transaction(async (tx) => {
    const duplicate = await tx.tryoutPackage.findUnique({ where: { name: input.name }, select: { id: true } });
    if (duplicate && duplicate.id !== input.id) throw new AppError("CONFLICT", "Nama paket sudah dipakai.");
    if (input.id && !(await tx.tryoutPackage.findUnique({ where: { id: input.id }, select: { id: true } }))) throw notFound("Paket");
    const pack = input.id
      ? await tx.tryoutPackage.update({ where: { id: input.id }, data: { name: input.name } })
      : await tx.tryoutPackage.create({ data: { name: input.name, createdById: actor.id } });
    await tx.tryoutPackageQuestion.deleteMany({ where: { packageId: pack.id } });
    await tx.tryoutPackageQuestion.createMany({
      data: input.subtests.flatMap((list, i) => list.map((questionId, n) => ({ packageId: pack.id, subtest: i + 1, number: n + 1, questionId }))),
    });
    await writeAudit(tx, { actor, action: "TRYOUT_PACKAGE.SAVE", entityType: "tryout_packages", entityId: pack.id, after: { name: input.name, counts: input.subtests.map((l) => l.length) } });
    return { id: pack.id };
  });
}

/** Alasan paket belum bisa dipakai event (kosong = lengkap). */
export async function tryoutPackageProblems(client: Tx | typeof db, packageId: string) {
  const rows = await client.tryoutPackageQuestion.findMany({
    where: { packageId },
    select: { subtest: true, question: { select: { status: true, isAnnulled: true } } },
  });
  return TRYOUT_SUBTESTS.flatMap((s) => {
    const mine = rows.filter((r) => r.subtest === s.order);
    const out: string[] = [];
    if (mine.length !== s.questions) out.push(`${s.name}: ${mine.length}/${s.questions} soal`);
    // Soal yang sudah diedit (versi baru) berstatus ARCHIVED; paket perlu menunjuk versi terbarunya.
    if (mine.some((r) => r.question.status !== "APPROVED" || r.question.isAnnulled)) out.push(`${s.name}: ada soal yang tidak lagi disetujui`);
    return out;
  });
}

/**
 * Salin paket ke tujuh jadwal mapel event Try Out lalu kunci (snapshot).
 * Hanya selama event masih DRAFT. Jendela ujian mengikuti tanggal pelaksanaan event.
 */
export async function materializeTryout(tx: Tx, competitionId: string) {
  const c = await tx.competition.findUniqueOrThrow({ where: { id: competitionId } });
  if (c.eventType !== "TRY_OUT" || c.status !== "DRAFT") return;
  const sessions = await tx.examSession.count({ where: { competitionSubject: { competitionId } } });
  if (sessions) throw invalidState("Event sudah memiliki sesi ujian; soalnya tidak bisa diganti.");
  if (!c.tryoutPackageId || !c.eventStartAt || !c.eventEndAt) return;
  const problems = await tryoutPackageProblems(tx, c.tryoutPackageId);
  if (problems.length) throw new AppError("VALIDATION", `Paket belum lengkap: ${problems.slice(0, 3).join("; ")}.`);
  const windowMs = c.eventEndAt.getTime() - c.eventStartAt.getTime();
  if (windowMs <= 60_000) throw new AppError("VALIDATION", "Waktu pelaksanaan Try Out (mulai–berakhir) terlalu pendek.");

  const subtests = await ensureTryoutSubjects(tx);
  const entries = await tx.tryoutPackageQuestion.findMany({
    where: { packageId: c.tryoutPackageId },
    orderBy: [{ subtest: "asc" }, { number: "asc" }],
    select: { subtest: true, number: true, questionId: true, question: { select: { difficulty: true } } },
  });
  const now = new Date();
  for (const subtest of subtests) {
    const data = {
      windowStartAt: c.eventStartAt,
      startCloseAt: new Date(c.eventEndAt.getTime() - 60_000),
      windowEndAt: c.eventEndAt,
      durationMinutes: Math.ceil(subtest.seconds / 60),
      durationSeconds: subtest.seconds,
      questionCount: subtest.questions,
      packageStatus: "LOCKED" as const,
      lockedAt: now,
    };
    const cs = await tx.competitionSubject.upsert({
      where: { competitionId_subjectId: { competitionId, subjectId: subtest.subjectId } },
      create: { ...data, competitionId, subjectId: subtest.subjectId },
      update: data,
    });
    await tx.competitionSubjectQuestion.deleteMany({ where: { competitionSubjectId: cs.id } });
    await tx.competitionSubjectQuestion.createMany({
      data: entries
        .filter((e) => e.subtest === subtest.order)
        .map((e) => ({
          competitionSubjectId: cs.id,
          questionNumber: e.number,
          questionId: e.questionId,
          difficultySnapshot: e.question.difficulty,
          pointsSnapshot: pointsForDifficulty(e.question.difficulty),
        })),
    });
  }
}

