import { z } from "zod";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, errorResponse } from "@/server/lib/errors";
import { isCatalogSubject } from "@/lib/subject-catalog";

const levelMap = {
  SD: { name: "SD/MI", sortOrder: 1 },
  SMP: { name: "SMP/MTs", sortOrder: 2 },
  SMA: { name: "SMA/MA/SMK", sortOrder: 3 },
  UNIVERSITAS: { name: "Universitas", sortOrder: 4 },
} as const;
const wib = (d: Date) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(d);
const schema = z.object({
  levelCode: z.enum(["SD", "SMP", "SMA", "UNIVERSITAS"]),
  // Kode katalog Universitas (mis. AC-UNIVERSITAS-BIN) lebih panjang dari 10 karakter.
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,40}$/),
  name: z.string().trim().min(2).max(80),
  windowStartAt: z.string().datetime().transform((value) => new Date(value)),
  startCloseAt: z.string().datetime().transform((value) => new Date(value)),
  windowEndAt: z.string().datetime().transform((value) => new Date(value)),
  questionCount: z.number().int().min(1).max(200).default(30),
}).refine((value) => value.windowStartAt <= value.startCloseAt && value.startCloseAt < value.windowEndAt, { path: ["windowEndAt"], message: "Urutan waktu mapel tidak valid." });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  try {
    const { id: competitionId } = await context.params;
    const input = schema.parse(await request.json());
    const subject = await db.$transaction(async (tx) => {
      const competition = await tx.competition.findUnique({ where: { id: competitionId }, select: { id: true, status: true } });
      if (!competition) throw new AppError("NOT_FOUND", "Event tidak ditemukan.");
      // Event terbit: boleh MENAMBAH mapel baru (peserta bisa langsung memilihnya); ubah jadwal tetap hanya saat Draf.
      if (competition.status !== "DRAFT" && competition.status !== "PUBLISHED") throw new AppError("INVALID_STATE", "Mapel hanya dapat ditambah saat event berstatus Draf atau Terbit.");
      const levelInfo = levelMap[input.levelCode];
      const level = await tx.educationLevel.upsert({
        where: { code: input.levelCode },
        create: { code: input.levelCode, name: levelInfo.name, sortOrder: levelInfo.sortOrder },
        update: { name: levelInfo.name, sortOrder: levelInfo.sortOrder, isActive: true },
      });
      // Hanya mapel dari daftar resmi jenjang ini yang boleh dijadwalkan.
      if (!isCatalogSubject(input.levelCode, input.name)) throw new AppError("VALIDATION", `"${input.name}" bukan mata pelajaran resmi untuk ${levelInfo.name}.`);
      // Pakai master yang sudah ada (nama sama pada jenjang ini) agar tidak tercipta mapel ganda.
      let master = await tx.subject.findFirst({ where: { educationLevelId: level.id, name: input.name }, orderBy: [{ isActive: "desc" }, { code: "asc" }] });
      if (!master) {
        const sameCode = await tx.subject.findUnique({ where: { educationLevelId_code: { educationLevelId: level.id, code: input.code } } });
        if (sameCode) throw new AppError("CONFLICT", `Kode ${input.code} sudah dipakai untuk "${sameCode.name}" pada jenjang ini.`);
        master = await tx.subject.create({ data: { educationLevelId: level.id, code: input.code, name: input.name, isActive: true } });
      } else if (!master.isActive) {
        master = await tx.subject.update({ where: { id: master.id }, data: { isActive: true } });
      }
      // Peserta hanya mengikuti mapel jenjangnya sendiri, jadi bentrok dicek per jenjang dalam event yang sama.
      const clash = await tx.competitionSubject.findFirst({
        where: { competitionId, NOT: { subjectId: master.id }, subject: { educationLevelId: level.id }, windowStartAt: { lt: input.windowEndAt }, windowEndAt: { gt: input.windowStartAt } },
        include: { subject: { select: { name: true } } },
      });
      if (clash) throw new AppError("CONFLICT", `Jadwal bentrok dengan ${clash.subject.name} ${levelInfo.name} (${wib(clash.windowStartAt)} – ${wib(clash.windowEndAt)} WIB). Atur waktu mapel agar tidak tumpang tindih.`);
      const existing = await tx.competitionSubject.findUnique({ where: { competitionId_subjectId: { competitionId, subjectId: master.id } } });
      if (existing && competition.status !== "DRAFT") throw new AppError("INVALID_STATE", `${input.name} ${levelInfo.name} sudah dijadwalkan. Jadwal mapel yang sudah ada hanya bisa diubah saat event berstatus Draf.`);
      // Durasi ujian selalu sama dengan selisih waktu mulai dan selesai (WIB) yang diatur admin.
      const durationMinutes = Math.round((input.windowEndAt.getTime() - input.windowStartAt.getTime()) / 60_000);
      if (durationMinutes < 1 || durationMinutes > 600) throw new AppError("VALIDATION", "Durasi jendela ujian harus 1–600 menit.");
      const schedule = { windowStartAt: input.windowStartAt, startCloseAt: input.startCloseAt, windowEndAt: input.windowEndAt, durationMinutes, questionCount: input.questionCount };
      const row = existing
        ? await tx.competitionSubject.update({ where: { id: existing.id }, data: schedule })
        : await tx.competitionSubject.create({ data: { competitionId, subjectId: master.id, ...schedule } });
      await writeAudit(tx, { actor, action: existing ? "COMPETITION_SUBJECT.UPDATE" : "COMPETITION_SUBJECT.CREATE", entityType: "competition_subjects", entityId: row.id, before: existing, after: row });
      return tx.competitionSubject.findUniqueOrThrow({ where: { id: row.id }, include: { subject: { include: { educationLevel: true } } } });
    });
    return Response.json({ subject }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
