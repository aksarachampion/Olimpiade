import { randomUUID } from "node:crypto";
import { get, put } from "@/server/lib/blob";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorResponse } from "@/server/lib/errors";
import { setKisiFile } from "@/server/modules/kisi/service";

export const runtime = "nodejs";

const MAX_SIZE = 20 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

async function requireStaff() {
  const actor = await getCurrentActor();
  if (!actor) return { error: fail(401, "UNAUTHENTICATED", "Silakan masuk terlebih dahulu.") };
  if (!STAFF_ROLES.includes(actor.role)) return { error: fail(403, "FORBIDDEN", "Akses khusus admin.") };
  return { actor };
}

/** Pratinjau berkas kisi-kisi satu mapel event: `?competitionSubjectId=…`. */
export async function GET(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const id = new URL(request.url).searchParams.get("competitionSubjectId") ?? "";
  if (!UUID.test(id)) return fail(422, "VALIDATION", "Mapel tidak valid.");
  const cs = await db.competitionSubject.findUnique({ where: { id }, select: { kisiFileKey: true } });
  if (!cs?.kisiFileKey) return fail(404, "NOT_FOUND", "Mapel ini belum punya berkas kisi-kisi.");
  try {
    const blob = await get(cs.kisiFileKey, { access: "private" });
    if (!blob || blob.statusCode !== 200) return fail(404, "NOT_FOUND", "Berkas kisi-kisi tidak ditemukan.");
    return new Response(blob.stream, { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="kisi-kisi.pdf"', "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
  } catch {
    return fail(503, "STORAGE_ERROR", "Berkas sementara tidak dapat dibuka.");
  }
}

/** Unggah/ganti PDF kisi-kisi untuk satu mapel event (form: competitionSubjectId, file). */
export async function POST(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const form = await request.formData().catch(() => null);
  const competitionSubjectId = form?.get("competitionSubjectId");
  const file = form?.get("file");
  if (typeof competitionSubjectId !== "string" || !UUID.test(competitionSubjectId) || !(file instanceof File)) {
    return fail(422, "VALIDATION", "Mapel dan file PDF wajib diisi.");
  }
  if (file.size < 1 || file.size > MAX_SIZE || file.type !== "application/pdf") return fail(422, "VALIDATION", "Kisi-kisi harus PDF maksimal 20 MB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") return fail(422, "VALIDATION", "Isi file bukan PDF yang valid.");

  const cs = await db.competitionSubject.findUnique({
    where: { id: competitionSubjectId },
    select: { id: true, competitionId: true, competition: { select: { name: true } }, subject: { select: { name: true } } },
  });
  if (!cs) return fail(404, "NOT_FOUND", "Mapel event tidak ditemukan.");
  let blob: Awaited<ReturnType<typeof put>>;
  try {
    blob = await put(`kisi/${cs.competitionId}/${cs.id}/${randomUUID()}.pdf`, bytes, {
      access: "private",
      addRandomSuffix: true,
      allowOverwrite: false,
      contentType: "application/pdf",
      cacheControlMaxAge: 60,
    });
  } catch {
    return fail(503, "STORAGE_ERROR", "Berkas gagal disimpan ke penyimpanan. Coba lagi beberapa saat.");
  }
  try {
    await setKisiFile(auth.actor, cs.id, blob.pathname);
    // Kabari peserta yang sudah memilih mapel ini bahwa berkasnya siap diunduh.
    const claimers = await db.kisiClaim.findMany({ where: { competitionSubjectId: cs.id }, select: { registration: { select: { userId: true } } } });
    const userIds = [...new Set(claimers.map((c) => c.registration.userId))];
    if (userIds.length) {
      await db.notification.createMany({
        data: userIds.map((userId) => ({
          userId,
          channel: "IN_APP" as const,
          deliveryStatus: "SENT" as const,
          sentAt: new Date(),
          templateCode: "KISI_READY",
          title: `Kisi-kisi ${cs.subject.name} sudah tersedia`,
          body: `Kisi-kisi ${cs.subject.name} · ${cs.competition.name} bisa kamu unduh di Kompetisi Saya.`,
          linkUrl: "/kompetisi#kisi-kisi",
        })),
      });
    }
    return Response.json({ uploaded: true, notified: userIds.length }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Lepas berkas kisi-kisi dari satu mapel event: `?competitionSubjectId=…`. */
export async function DELETE(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const id = new URL(request.url).searchParams.get("competitionSubjectId") ?? "";
  if (!UUID.test(id)) return fail(422, "VALIDATION", "Mapel tidak valid.");
  try {
    await setKisiFile(auth.actor, id, null);
    return Response.json({ removed: true });
  } catch (error) {
    return errorResponse(error);
  }
}
