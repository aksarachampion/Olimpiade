import { get } from "@/server/lib/blob";
import { getCurrentActor } from "@/server/auth/session";
import { db } from "@/server/db";

export async function GET(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (actor.role !== "PARTICIPANT") return Response.json({ error: { code: "FORBIDDEN", message: "Materi ini khusus peserta." } }, { status: 403 });

  const competitionId = new URL(request.url).searchParams.get("competitionId");
  if (competitionId && !/^[0-9a-f-]{36}$/i.test(competitionId)) return Response.json({ error: { code: "VALIDATION", message: "Event tidak valid." } }, { status: 422 });
  const entitlement = await db.vipEarlyBenefit.findFirst({
    where: {
      userId: actor.id,
      eligible: true,
      accessStatus: "GRANTED",
      materialRef: { not: null },
      registration: { status: "ACTIVE", registrationType: "VIP", ...(competitionId ? { competitionId } : {}) },
    },
    orderBy: { ordinal: "asc" },
    select: { materialRef: true, ordinal: true, registration: { select: { priceAmount: true, payments: { where: { purpose: "REGISTRATION", status: "PAID" }, select: { amount: true } } } } },
  });
  if (!entitlement?.materialRef || !entitlement.registration.payments.some((payment) => payment.amount === entitlement.registration.priceAmount)) {
    return Response.json({ error: { code: "FORBIDDEN", message: "Akun ini belum memiliki akses materi VIP." } }, { status: 403 });
  }

  try {
    const blob = await get(entitlement.materialRef, {
      access: "private",
      ifNoneMatch: request.headers.get("if-none-match") ?? undefined,
    });
    if (!blob) return Response.json({ error: { code: "NOT_FOUND", message: "Materi tidak ditemukan." } }, { status: 404 });
    if (blob.statusCode === 304) {
      return new Response(null, {
        status: 304,
        headers: { ETag: blob.blob.etag, "Cache-Control": "private, no-store" },
      });
    }
    return new Response(blob.stream, {
      headers: {
        "Content-Type": blob.blob.contentType,
        "Content-Disposition": 'inline; filename="kisi-kisi-vip.pdf"',
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
        "Cache-Control": "private, no-store",
        ETag: blob.blob.etag,
      },
    });
  } catch {
    return Response.json({ error: { code: "STORAGE_ERROR", message: "Materi sementara tidak dapat dibuka." } }, { status: 503 });
  }
}
