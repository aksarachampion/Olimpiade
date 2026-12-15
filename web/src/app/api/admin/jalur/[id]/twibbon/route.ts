import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { del, put } from "@/server/lib/blob";
import { pngSize, twibbonFramePath } from "@/server/modules/registrations/twibbon-frame";

export const runtime = "nodejs";

const MAX_SIZE = 5 * 1024 * 1024;

async function staff() {
  const actor = await getCurrentActor();
  if (!actor) return { error: Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 }) };
  if (!STAFF_ROLES.includes(actor.role)) return { error: Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 }) };
  return { actor };
}

/** Unggah/ganti bingkai twibbon event: PNG persegi (disarankan 1080×1080) dengan area foto transparan. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await staff();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const competition = await db.competition.findUnique({ where: { id }, select: { id: true } });
  if (!competition) return Response.json({ error: { code: "NOT_FOUND", message: "Event tidak ditemukan." } }, { status: 404 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size < 1 || file.size > MAX_SIZE) {
    return Response.json({ error: { code: "VALIDATION", message: "Bingkai harus file PNG maksimal 5 MB." } }, { status: 422 });
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const size = pngSize(bytes);
  if (!size) return Response.json({ error: { code: "VALIDATION", message: "Bingkai harus PNG (agar area foto bisa transparan)." } }, { status: 422 });
  if (size.width !== size.height || size.width < 600 || size.width > 4000) {
    return Response.json({ error: { code: "VALIDATION", message: `Bingkai harus persegi, minimal 600×600 (disarankan 1080×1080). File ini ${size.width}×${size.height}.` } }, { status: 422 });
  }
  try {
    await put(twibbonFramePath(id), bytes, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "image/png", cacheControlMaxAge: 60 });
  } catch {
    return Response.json({ error: { code: "STORAGE_ERROR", message: "Bingkai gagal disimpan. Coba lagi beberapa saat." } }, { status: 503 });
  }
  await writeAudit(db, { actor: auth.actor, action: "COMPETITION.TWIBBON_UPLOAD", entityType: "competitions", entityId: id, after: { width: size.width, height: size.height, bytes: bytes.length } });
  return Response.json({ hasTwibbonFrame: true }, { status: 201 });
}

/** Hapus bingkai event → peserta kembali memakai bingkai bawaan Aksara Champion. */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  const auth = await staff();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  try {
    await del(twibbonFramePath(id));
  } catch {
    return Response.json({ error: { code: "STORAGE_ERROR", message: "Bingkai gagal dihapus. Coba lagi beberapa saat." } }, { status: 503 });
  }
  await writeAudit(db, { actor: auth.actor, action: "COMPETITION.TWIBBON_RESET", entityType: "competitions", entityId: id });
  return Response.json({ hasTwibbonFrame: false });
}
