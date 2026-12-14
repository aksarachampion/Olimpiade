import { randomUUID } from "node:crypto";
import { put } from "@/server/lib/blob";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";

export const runtime = "nodejs";

const MAX_SIZE = 20 * 1024 * 1024;

export async function POST(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const competitionId = form?.get("competitionId");
  const file = form?.get("file");
  if (typeof competitionId !== "string" || !/^[0-9a-f-]{36}$/i.test(competitionId) || !(file instanceof File)) {
    return Response.json({ error: { code: "VALIDATION", message: "Event dan file PDF wajib diisi." } }, { status: 422 });
  }
  if (file.size < 1 || file.size > MAX_SIZE || file.type !== "application/pdf") {
    return Response.json({ error: { code: "VALIDATION", message: "Materi harus PDF maksimal 20 MB." } }, { status: 422 });
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    return Response.json({ error: { code: "VALIDATION", message: "Isi file bukan PDF yang valid." } }, { status: 422 });
  }

  const competition = await db.competition.findUnique({ where: { id: competitionId }, select: { id: true } });
  if (!competition) return Response.json({ error: { code: "NOT_FOUND", message: "Event tidak ditemukan." } }, { status: 404 });
  const blob = await put(`vip-material/${competitionId}/${randomUUID()}.pdf`, bytes, {
    access: "private",
    addRandomSuffix: true,
    allowOverwrite: false,
    contentType: "application/pdf",
    cacheControlMaxAge: 60,
  });

  try {
    const updated = await db.$transaction(async (tx) => {
      await tx.competition.update({ where: { id: competitionId }, data: { vipMaterialFileKey: blob.pathname, updatedById: actor.id } });
      const benefits = await tx.vipEarlyBenefit.updateMany({
        where: { eligible: true, registration: { competitionId } },
        data: { materialRef: blob.pathname, accessStatus: "GRANTED", grantedAt: new Date() },
      });
      await writeAudit(tx, {
        actor,
        action: "VIP.MATERIAL_UPLOAD",
        entityType: "competitions",
        entityId: competitionId,
        after: { path: blob.pathname, entitledBenefitsUpdated: benefits.count },
      });
      return benefits.count;
    });
    return Response.json({ materialConfigured: true, eligibleBenefitsUpdated: updated }, { status: 201 });
  } catch {
    return Response.json({ error: { code: "DATABASE_ERROR", message: "Materi terunggah tetapi belum terhubung ke event." } }, { status: 500 });
  }
}
