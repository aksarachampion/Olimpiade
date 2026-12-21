import "server-only";
import { z } from "zod";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, notFound } from "@/server/lib/errors";
import { customSubjectCode, isCustomSubjectCode } from "@/lib/subject-catalog";
import { BASE_LEVEL_CODES } from "./eligibility";

/** UI-ADM-07 Jenjang & UI-ADM-08 Mata pelajaran. Nonaktifkan, bukan hapus. */

export const levelSchema = z.object({
  // "UNIVERSITAS" (11 karakter) adalah kode resmi; batas 10 membuat jenjang ini tidak bisa diubah.
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,20}$/),
  name: z.string().trim().min(2).max(60),
  sortOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
  /** Jenjang tambahan: jenjang profil yang boleh ikut (checkbox). Diabaikan untuk 4 jenjang dasar. */
  eligibleLevelCodes: z.array(z.enum(BASE_LEVEL_CODES)).max(BASE_LEVEL_CODES.length).optional(),
});

export const subjectSchema = z.object({
  educationLevelId: z.string().uuid(),
  // Kode katalog (mis. AC-UNIVERSITAS-BIN) bisa lebih dari 10 karakter; samakan dengan jadwal mapel event.
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,40}$/),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
  sortOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export function listLevels(opts: { activeOnly?: boolean } = {}) {
  return db.educationLevel.findMany({
    where: opts.activeOnly ? { isActive: true } : undefined,
    orderBy: { sortOrder: "asc" },
    include: { _count: { select: { subjects: true } } },
  });
}

export function listSubjects(opts: { educationLevelId?: string; activeOnly?: boolean } = {}) {
  return db.subject.findMany({
    where: {
      ...(opts.educationLevelId ? { educationLevelId: opts.educationLevelId } : {}),
      ...(opts.activeOnly ? { isActive: true } : {}),
    },
    orderBy: [{ educationLevel: { sortOrder: "asc" } }, { sortOrder: "asc" }],
    include: { educationLevel: true },
  });
}

export async function saveLevel(actor: Actor, raw: unknown, id?: string) {
  const parsed = levelSchema.parse(raw);
  const isBase = (BASE_LEVEL_CODES as readonly string[]).includes(parsed.code);
  // 4 jenjang dasar tidak berubah: pesertanya hanya jenjangnya sendiri.
  const eligibleLevelCodes = isBase ? [] : parsed.eligibleLevelCodes ? [...new Set(parsed.eligibleLevelCodes)] : undefined;
  if (!id && !isBase && !eligibleLevelCodes?.length) throw new AppError("VALIDATION", "Centang minimal satu jenjang yang boleh ikut.");
  if (id && !isBase && eligibleLevelCodes && eligibleLevelCodes.length === 0) throw new AppError("VALIDATION", "Centang minimal satu jenjang yang boleh ikut.");
  const data = { ...parsed, eligibleLevelCodes };
  return db.$transaction(async (tx) => {
    const before = id ? await tx.educationLevel.findUnique({ where: { id } }) : null;
    if (before && (BASE_LEVEL_CODES as readonly string[]).includes(before.code) && before.code !== parsed.code) {
      throw new AppError("VALIDATION", "Kode 4 jenjang dasar tidak bisa diubah.");
    }
    const row = id
      ? await tx.educationLevel.update({ where: { id }, data })
      : await tx.educationLevel.create({ data });
    await writeAudit(tx, { actor, action: id ? "LEVEL.UPDATE" : "LEVEL.CREATE", entityType: "education_levels", entityId: row.id, before, after: row });
    return row;
  });
}

export async function saveSubject(actor: Actor, raw: unknown, id?: string) {
  const data = subjectSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const before = id ? await tx.subject.findUnique({ where: { id } }) : null;
    if (before && isCustomSubjectCode(before.code)) {
      // Mapel tambahan admin: kode tetap (dipakai sebagai id katalog), nama boleh diubah asal tidak bentrok.
      data.code = before.code;
      const duplicate = await tx.subject.findFirst({ where: { id: { not: before.id }, educationLevelId: data.educationLevelId, name: { equals: data.name, mode: "insensitive" } }, select: { id: true } });
      if (duplicate) throw new AppError("CONFLICT", `${data.name} sudah ada di jenjang ini.`);
    }
    const row = id ? await tx.subject.update({ where: { id }, data }) : await tx.subject.create({ data });
    await writeAudit(tx, { actor, action: id ? "SUBJECT.UPDATE" : "SUBJECT.CREATE", entityType: "subjects", entityId: row.id, before, after: row });
    return row;
  });
}

/** Mapel baru untuk satu atau beberapa jenjang sekaligus (mis. SMA + Universitas): satu baris per jenjang. */
export const newSubjectSchema = z.object({
  name: z.string().trim().min(2, "Nama mapel minimal 2 karakter").max(80),
  description: z.string().trim().max(500).optional(),
  levelIds: z.array(z.string().uuid()).min(1, "Pilih minimal satu jenjang").max(20),
});

export async function createSubjectForLevels(actor: Actor, raw: unknown) {
  const input = newSubjectSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const levels = await tx.educationLevel.findMany({ where: { id: { in: input.levelIds } }, select: { id: true, code: true, name: true } });
    if (levels.length !== new Set(input.levelIds).size) throw new AppError("VALIDATION", "Jenjang tidak ditemukan.");
    const created = [];
    for (const level of levels) {
      const duplicate = await tx.subject.findFirst({ where: { educationLevelId: level.id, name: { equals: input.name, mode: "insensitive" } }, select: { id: true } });
      if (duplicate) throw new AppError("CONFLICT", `${input.name} sudah ada untuk jenjang ${level.name}.`);
      const last = await tx.subject.aggregate({ where: { educationLevelId: level.id }, _max: { sortOrder: true } });
      const row = await tx.subject.create({
        data: {
          educationLevelId: level.id,
          code: customSubjectCode(level.code, input.name),
          name: input.name,
          description: input.description || null,
          sortOrder: (last._max.sortOrder ?? 0) + 1,
          isActive: true,
        },
      });
      await writeAudit(tx, { actor, action: "SUBJECT.CREATE", entityType: "subjects", entityId: row.id, after: row });
      created.push(row);
    }
    return created;
  });
}

/* ---------- Hapus: hanya data tambahan admin, dan hanya bila belum dipakai ---------- */

function usageText(parts: Array<[number, string]>) {
  return parts.filter(([n]) => n > 0).map(([n, label]) => `${n} ${label}`).join(", ");
}

/** Hapus mapel tambahan admin (kode "MP-…"). Mapel resmi/lama tidak bisa dihapus — nonaktifkan saja. */
export async function deleteSubject(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const before = await tx.subject.findUnique({
      where: { id },
      include: { _count: { select: { competitionSubjects: true, questions: true, leaderboards: true, leaderboardPrizes: true } } },
    });
    if (!before) throw notFound("Mata pelajaran");
    if (!isCustomSubjectCode(before.code)) throw new AppError("FORBIDDEN", "Mapel bawaan tidak bisa dihapus. Nonaktifkan saja bila tidak dipakai.");
    const used = usageText([
      [before._count.competitionSubjects, "jadwal event"],
      [before._count.questions, "butir soal"],
      [before._count.leaderboards, "leaderboard"],
      [before._count.leaderboardPrizes, "hadiah"],
    ]);
    if (used) throw new AppError("CONFLICT", `${before.name} sudah dipakai (${used}). Hapus pemakaiannya dulu atau nonaktifkan mapel ini.`);
    await tx.subject.delete({ where: { id } });
    await writeAudit(tx, { actor, action: "SUBJECT.DELETE", entityType: "subjects", entityId: id, before });
    return { id };
  });
}

/**
 * Hapus jenjang tambahan. 4 jenjang dasar tidak bisa dihapus. Mapel di bawahnya ikut terhapus
 * bila semuanya belum dipakai; jenjang yang sudah punya peserta/pendaftaran/pemakaian lain ditolak.
 */
export async function deleteLevel(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const before = await tx.educationLevel.findUnique({
      where: { id },
      include: {
        _count: { select: { profiles: true, registrations: true, announcements: true, leaderboards: true, leaderboardPrizes: true } },
        subjects: { select: { id: true, code: true, name: true, _count: { select: { competitionSubjects: true, questions: true, leaderboards: true, leaderboardPrizes: true } } } },
      },
    });
    if (!before) throw notFound("Jenjang");
    if ((BASE_LEVEL_CODES as readonly string[]).includes(before.code)) throw new AppError("FORBIDDEN", "4 jenjang dasar tidak bisa dihapus.");
    const usedSubjects = before.subjects.filter((s) => s._count.competitionSubjects + s._count.questions + s._count.leaderboards + s._count.leaderboardPrizes > 0);
    const used = usageText([
      [before._count.profiles, "profil peserta"],
      [before._count.registrations, "pendaftaran"],
      [before._count.announcements, "pengumuman"],
      [before._count.leaderboards, "leaderboard"],
      [before._count.leaderboardPrizes, "hadiah"],
      [usedSubjects.length, "mapel yang sudah dijadwalkan/berisi soal"],
    ]);
    if (used) throw new AppError("CONFLICT", `${before.name} sudah dipakai (${used}). Nonaktifkan saja jenjang ini.`);
    if (before.subjects.length) await tx.subject.deleteMany({ where: { educationLevelId: id } });
    await tx.educationLevel.delete({ where: { id } });
    await writeAudit(tx, { actor, action: "LEVEL.DELETE", entityType: "education_levels", entityId: id, before });
    return { id, deletedSubjects: before.subjects.length };
  });
}
