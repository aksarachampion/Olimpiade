import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, errorResponse } from "@/server/lib/errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Hapus jadwal mapel dari event. Hanya saat event masih DRAFT dan mapel belum dipakai
 * pendaftaran atau ujian (data historis tidak pernah dihapus).
 */
export async function DELETE(request: Request, context: { params: Promise<{ id: string; subjectId: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  try {
    const { id: competitionId, subjectId } = await context.params;
    if (!UUID.test(competitionId) || !UUID.test(subjectId)) throw new AppError("VALIDATION", "Identitas tidak valid.");
    await db.$transaction(async (tx) => {
      const competition = await tx.competition.findUnique({ where: { id: competitionId }, select: { status: true } });
      if (!competition) throw new AppError("NOT_FOUND", "Event tidak ditemukan.");
      if (competition.status !== "DRAFT") throw new AppError("INVALID_STATE", "Jadwal mapel hanya dapat dihapus saat event masih berstatus Draf.");
      const row = await tx.competitionSubject.findFirst({ where: { id: subjectId, competitionId }, include: { subject: { select: { name: true } } } });
      if (!row) throw new AppError("NOT_FOUND", "Jadwal mapel tidak ditemukan pada event ini.");
      const used = await tx.registrationSubject.count({ where: { competitionSubjectId: subjectId } });
      if (used > 0) throw new AppError("CONFLICT", `${row.subject.name} sudah dipilih ${used} peserta; jadwal tidak dapat dihapus.`);
      await tx.competitionSubject.delete({ where: { id: subjectId } });
      await writeAudit(tx, { actor, action: "COMPETITION_SUBJECT.DELETE", entityType: "competition_subjects", entityId: subjectId, before: row });
    });
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
