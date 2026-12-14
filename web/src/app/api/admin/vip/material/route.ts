import { randomUUID } from "node:crypto";
import { get, put } from "@/server/lib/blob";
import { excludeDemoCompetitions } from "@/lib/demo-event";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";

export const runtime = "nodejs";

const MAX_SIZE = 20 * 1024 * 1024;

async function requireStaff() {
  const actor = await getCurrentActor();
  if (!actor) return { error: Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 }) };
  if (!STAFF_ROLES.includes(actor.role)) return { error: Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 }) };
  return { actor };
}

/**
 * GET tanpa parameter: daftar event + status materi kisi-kisi VIP (terpasang, jumlah penerima).
 * GET ?competitionId=…&file=1: buka PDF materi yang sedang terpasang (pratinjau admin).
 */
export async function GET(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const url = new URL(request.url);
  const competitionId = url.searchParams.get("competitionId");
  if (competitionId && url.searchParams.get("file") === "1") {
    if (!/^[0-9a-f-]{36}$/i.test(competitionId)) return Response.json({ error: { code: "VALIDATION", message: "Event tidak valid." } }, { status: 422 });
    const competition = await db.competition.findUnique({ where: { id: competitionId }, select: { vipMaterialFileKey: true } });
    if (!competition?.vipMaterialFileKey) return Response.json({ error: { code: "NOT_FOUND", message: "Event ini belum punya materi." } }, { status: 404 });
    try {
      const blob = await get(competition.vipMaterialFileKey, { access: "private" });
      if (!blob || blob.statusCode !== 200) return Response.json({ error: { code: "NOT_FOUND", message: "File materi tidak ditemukan." } }, { status: 404 });
      return new Response(blob.stream, { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="kisi-kisi-vip.pdf"', "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
    } catch {
      return Response.json({ error: { code: "STORAGE_ERROR", message: "Materi sementara tidak dapat dibuka." } }, { status: 503 });
    }
  }
  const competitions = await db.competition.findMany({
    where: { ...excludeDemoCompetitions, vipRegistrationEnabled: true, status: { not: "ARCHIVED" } },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, vipMaterialFileKey: true, updatedAt: true },
  });
  const perEvent = await Promise.all(competitions.map(async (c) => {
    const [granted, waiting] = await Promise.all([
      db.vipEarlyBenefit.count({ where: { eligible: true, accessStatus: "GRANTED", registration: { competitionId: c.id } } }),
      db.vipEarlyBenefit.count({ where: { eligible: true, accessStatus: "WAITING_MATERIAL", registration: { competitionId: c.id } } }),
    ]);
    return { id: c.id, name: c.name, hasMaterial: Boolean(c.vipMaterialFileKey), granted, waiting };
  }));
  return Response.json({ competitions: perEvent });
}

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

  const competition = await db.competition.findUnique({ where: { id: competitionId }, select: { id: true, name: true } });
  if (!competition) return Response.json({ error: { code: "NOT_FOUND", message: "Event tidak ditemukan." } }, { status: 404 });
  let blob: Awaited<ReturnType<typeof put>>;
  try {
    blob = await put(`vip-material/${competitionId}/${randomUUID()}.pdf`, bytes, {
      access: "private",
      addRandomSuffix: true,
      allowOverwrite: false,
      contentType: "application/pdf",
      cacheControlMaxAge: 60,
    });
  } catch {
    return Response.json({ error: { code: "STORAGE_ERROR", message: "Materi gagal disimpan ke penyimpanan. Coba lagi beberapa saat." } }, { status: 503 });
  }

  try {
    const updated = await db.$transaction(async (tx) => {
      await tx.competition.update({ where: { id: competitionId }, data: { vipMaterialFileKey: blob.pathname, updatedById: actor.id } });
      const recipients = await tx.vipEarlyBenefit.findMany({ where: { eligible: true, registration: { competitionId } }, select: { userId: true } });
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
      // Kabari penerima benefit lewat notifikasi in-app (tautan langsung ke kartu kisi-kisi).
      const userIds = [...new Set(recipients.map((r) => r.userId))];
      if (userIds.length) {
        await tx.notification.createMany({
          data: userIds.map((userId) => ({
            userId,
            channel: "IN_APP" as const,
            deliveryStatus: "SENT" as const,
            sentAt: new Date(),
            templateCode: "VIP_MATERIAL_READY",
            title: "Kisi-kisi VIP sudah tersedia",
            body: `Materi kisi-kisi ${competition.name} bisa kamu buka di Kompetisi Saya.`,
            linkUrl: "/kompetisi#kisi-vip",
          })),
        });
      }
      return benefits.count;
    });
    return Response.json({ materialConfigured: true, eligibleBenefitsUpdated: updated }, { status: 201 });
  } catch {
    return Response.json({ error: { code: "DATABASE_ERROR", message: "Materi terunggah tetapi belum terhubung ke event." } }, { status: 500 });
  }
}
