import { z } from "zod";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorResponse, AppError } from "@/server/lib/errors";
import { writeAudit } from "@/server/lib/audit";
import { FREE_EVIDENCE_RULES, MAX_REQUIREMENT_FILES } from "@/server/modules/registrations/policies";

const link = z.string().trim().max(2048).refine((value) => {
  if (!value) return true;
  try { return new URL(value).protocol === "https:"; } catch { return false; }
}, "Tautan harus menggunakan HTTPS.");
const schema = z.object({
  requirements: z.array(z.object({
    id: z.string().uuid(),
    title: z.string().trim().min(3, "Judul syarat minimal 3 karakter.").max(120).optional(),
    minFiles: z.number().int().min(1).max(MAX_REQUIREMENT_FILES).optional(),
    description: z.string().trim().min(5).max(1000),
    actionUrl: link,
    actionLabel: z.string().trim().max(100),
  })).length(5),
});

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  try {
    const { id } = await context.params;
    const input = schema.parse(await request.json());
    const rows = await db.freeRequirement.findMany({ where: { competitionId: id, isActive: true, isRequired: true }, orderBy: { sortOrder: "asc" }, select: { id: true, title: true, minFiles: true, sortOrder: true } });
    const valid = rows.length === FREE_EVIDENCE_RULES.length && rows.every((row, index) => row.sortOrder === index + 1);
    if (!valid) throw new AppError("INVALID_STATE", "Konfigurasi event belum memiliki lima persyaratan wajib. Muat ulang daftar event atau hubungi administrator.");
    const supplied = new Map(input.requirements.map((item) => [item.id, item]));
    if (rows.some((row) => !supplied.has(row.id)) || supplied.size !== rows.length) throw new AppError("VALIDATION", "Daftar persyaratan tidak sesuai dengan event.");
    const updated = await db.$transaction(async (tx) => {
      const rows = await Promise.all(input.requirements.map((item) => tx.freeRequirement.update({ where: { id: item.id }, data: { ...(item.title ? { title: item.title } : {}), ...(item.minFiles ? { minFiles: item.minFiles } : {}), description: item.description, actionUrl: item.actionUrl || null, actionLabel: item.actionLabel || null } })));
      await writeAudit(tx, { actor, action: "COMPETITION.REQUIREMENTS.UPDATE", entityType: "competitions", entityId: id, after: { requirementIds: rows.map((item) => item.id) } });
      return rows;
    });
    return Response.json({ requirements: updated });
  } catch (error) { return errorResponse(error); }
}
