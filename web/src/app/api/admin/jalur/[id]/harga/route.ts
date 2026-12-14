import { z } from "zod";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { errorResponse, notFound } from "@/server/lib/errors";

const schema = z.object({
  vipPrice: z.number().int().min(0).max(10_000_000),
  vipExtraSubjectPrice: z.number().int().min(0).max(10_000_000),
});

/**
 * Ubah harga VIP & harga mapel tambahan. Hanya berlaku untuk pendaftaran/tagihan BARU:
 * nominal pendaftaran dan tagihan yang sudah dibuat tetap tersimpan apa adanya.
 */
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  try {
    const { id } = await context.params;
    const input = schema.parse(await request.json());
    const updated = await db.$transaction(async (tx) => {
      const before = await tx.competition.findUnique({ where: { id }, select: { vipPrice: true, vipExtraSubjectPrice: true } });
      if (!before) throw notFound("Event");
      const row = await tx.competition.update({
        where: { id },
        data: { vipPrice: BigInt(input.vipPrice), vipExtraSubjectPrice: BigInt(input.vipExtraSubjectPrice), updatedById: actor.id },
        select: { vipPrice: true, vipExtraSubjectPrice: true },
      });
      await writeAudit(tx, {
        actor, action: "COMPETITION.PRICE_UPDATE", entityType: "competitions", entityId: id,
        before: { vipPrice: Number(before.vipPrice), vipExtraSubjectPrice: Number(before.vipExtraSubjectPrice) },
        after: input,
      });
      return row;
    });
    return Response.json({ vipPrice: Number(updated.vipPrice), vipExtraSubjectPrice: Number(updated.vipExtraSubjectPrice) });
  } catch (error) { return errorResponse(error); }
}
