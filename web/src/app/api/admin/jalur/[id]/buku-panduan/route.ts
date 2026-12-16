import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { del, get, put } from "@/server/lib/blob";
import { AppError, errorResponse, notFound } from "@/server/lib/errors";
import { GUIDEBOOK_MAX_SIZE, guidebookPath, isGuidebookKey } from "@/server/modules/competitions/guidebook";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function staff() {
  const actor = await getCurrentActor();
  if (!actor) return { error: Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 }) };
  if (!STAFF_ROLES.includes(actor.role)) return { error: Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 }) };
  return { actor };
}

function originError(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  return null;
}

async function findCompetition(id: string) {
  if (!UUID_RE.test(id)) throw notFound("Event");
  const competition = await db.competition.findUnique({ where: { id }, select: { id: true, guidebookFileKey: true } });
  if (!competition) throw notFound("Event");
  return competition;
}

/** Hapus blob lama tanpa menggagalkan permintaan (file yatim hanya memakan ruang). */
async function removeBlob(key: string) {
  try { await del(key); } catch (error) { console.error("[buku-panduan] blob lama gagal dihapus", key, error); }
}

/** Pratinjau admin: buka PDF buku panduan yang sedang terpasang. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await staff();
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const competition = await findCompetition(id);
    if (!isGuidebookKey(competition.guidebookFileKey, competition.id)) throw new AppError("NOT_FOUND", "Event ini belum punya buku panduan.");
    let blob: Awaited<ReturnType<typeof get>>;
    try {
      blob = await get(competition.guidebookFileKey, { access: "private" });
    } catch {
      return Response.json({ error: { code: "STORAGE_ERROR", message: "Buku panduan sementara tidak dapat dibuka." } }, { status: 503 });
    }
    if (!blob || blob.statusCode !== 200) throw new AppError("NOT_FOUND", "File buku panduan tidak ditemukan di penyimpanan.");
    return new Response(blob.stream, {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="buku-panduan.pdf"', "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" },
    });
  } catch (error) { return errorResponse(error); }
}

/** Unggah/ganti buku panduan event: PDF maks. 20 MB. Blob lama dihapus setelah kunci baru tersimpan. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const bad = originError(request);
  if (bad) return bad;
  const auth = await staff();
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const competition = await findCompetition(id);
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File) || file.size < 1) throw new AppError("VALIDATION", "Pilih file PDF buku panduan.");
    if (file.size > GUIDEBOOK_MAX_SIZE) throw new AppError("VALIDATION", "Ukuran buku panduan maksimal 20 MB.");
    if (file.type && file.type !== "application/pdf") throw new AppError("VALIDATION", "Buku panduan harus berupa file PDF.");
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") throw new AppError("VALIDATION", "Isi file bukan PDF yang valid.");

    let pathname: string;
    try {
      const blob = await put(guidebookPath(competition.id), bytes, { access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: "application/pdf", cacheControlMaxAge: 60 });
      pathname = blob.pathname;
    } catch {
      return Response.json({ error: { code: "STORAGE_ERROR", message: "Buku panduan gagal disimpan. Coba lagi beberapa saat." } }, { status: 503 });
    }

    const previous = competition.guidebookFileKey;
    try {
      await db.$transaction(async (tx) => {
        await tx.competition.update({ where: { id: competition.id }, data: { guidebookFileKey: pathname, updatedById: auth.actor.id } });
        await writeAudit(tx, {
          actor: auth.actor,
          action: previous ? "COMPETITION.GUIDEBOOK_REPLACE" : "COMPETITION.GUIDEBOOK_UPLOAD",
          entityType: "competitions",
          entityId: competition.id,
          before: previous ? { path: previous } : undefined,
          after: { path: pathname, fileName: file.name.slice(0, 200), bytes: bytes.length },
        });
      });
    } catch (error) {
      await removeBlob(pathname);
      throw error;
    }
    if (isGuidebookKey(previous, competition.id) && previous !== pathname) await removeBlob(previous);
    return Response.json({ hasGuidebook: true, guidebook: { size: bytes.length, uploadedAt: new Date().toISOString() } }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}

/** Lepas buku panduan event. Tanpa file, peserta melihat "Buku panduan belum diunggah panitia". */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const bad = originError(request);
  if (bad) return bad;
  const auth = await staff();
  if (auth.error) return auth.error;
  try {
    const { id } = await context.params;
    const competition = await findCompetition(id);
    const previous = competition.guidebookFileKey;
    if (!previous) return Response.json({ hasGuidebook: false });
    await db.$transaction(async (tx) => {
      await tx.competition.update({ where: { id: competition.id }, data: { guidebookFileKey: null, updatedById: auth.actor.id } });
      await writeAudit(tx, { actor: auth.actor, action: "COMPETITION.GUIDEBOOK_REMOVE", entityType: "competitions", entityId: competition.id, before: { path: previous } });
    });
    if (isGuidebookKey(previous, competition.id)) await removeBlob(previous);
    return Response.json({ hasGuidebook: false });
  } catch (error) { return errorResponse(error); }
}
