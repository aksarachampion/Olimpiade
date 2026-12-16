import "server-only";
import { z } from "zod";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";

/** UI-ADM-07 Jenjang & UI-ADM-08 Mata pelajaran. Nonaktifkan, bukan hapus. */

export const levelSchema = z.object({
  // "UNIVERSITAS" (11 karakter) adalah kode resmi; batas 10 membuat jenjang ini tidak bisa diubah.
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,20}$/),
  name: z.string().trim().min(2).max(60),
  sortOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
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
  const data = levelSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const before = id ? await tx.educationLevel.findUnique({ where: { id } }) : null;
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
    const row = id ? await tx.subject.update({ where: { id }, data }) : await tx.subject.create({ data });
    await writeAudit(tx, { actor, action: id ? "SUBJECT.UPDATE" : "SUBJECT.CREATE", entityType: "subjects", entityId: row.id, before, after: row });
    return row;
  });
}
