import "server-only";
import { getCurrentActor, STAFF_ROLES, type Actor } from "@/server/auth/session";
import { AppError, notFound } from "@/server/lib/errors";
import { TEMPLATE_MAX_BYTES } from "@/server/modules/certificates/templates";

/** Bantuan bersama route template sertifikat (bukan route; Next hanya memakai route.ts). */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertTemplateId(id: string) {
  if (!UUID.test(id)) throw notFound("Template sertifikat");
  return id;
}

/** Mutasi admin hanya dari origin aplikasi sendiri (CSRF). */
export function crossOriginResponse(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  return null;
}

/** Untuk route yang tidak membalas JSON (PDF/gambar): cek sesi + peran staf. */
export async function staffOrResponse(): Promise<{ actor: Actor; error?: undefined } | { error: Response; actor?: undefined }> {
  const actor = await getCurrentActor();
  if (!actor) return { error: Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 }) };
  if (!STAFF_ROLES.includes(actor.role)) return { error: Response.json({ error: { code: "FORBIDDEN", message: "Anda tidak memiliki akses untuk tindakan ini." } }, { status: 403 }) };
  return { actor };
}

/** Ambil file gambar latar dari multipart form; batasi ukuran sebelum dibaca ke memori. */
export async function readBackgroundFile(form: FormData | null) {
  const file = form?.get("file");
  if (!(file instanceof File) || file.size < 1) throw new AppError("VALIDATION", "Pilih gambar latar sertifikat (PNG atau JPG).");
  if (file.size > TEMPLATE_MAX_BYTES) throw new AppError("VALIDATION", "Ukuran gambar latar maksimal 4 MB.");
  return Buffer.from(await file.arrayBuffer());
}
