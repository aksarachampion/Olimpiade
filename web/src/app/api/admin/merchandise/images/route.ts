import { randomUUID } from "node:crypto";
import { get, put } from "@/server/lib/blob";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { isValidPaymentProofFile } from "@/lib/payment-proof";

export const runtime = "nodejs";

/**
 * Unggah foto produk ke Blob privat. Mengembalikan kunci berkas yang lalu
 * disimpan di `imageFileKeys` saat produk disimpan.
 */
export async function POST(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !(await isValidPaymentProofFile(file))) {
    return Response.json({ error: { code: "VALIDATION", message: "Foto harus JPG, PNG, atau WebP yang valid, maksimal 4 MB." } }, { status: 422 });
  }
  const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
  try {
    const blob = await put(`merchandise/${randomUUID()}.${ext}`, file, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: file.type,
      cacheControlMaxAge: 60,
    });
    return Response.json({ key: blob.pathname }, { status: 201 });
  } catch {
    return Response.json({ error: { code: "PROVIDER_ERROR", message: "Foto gagal diunggah. Pastikan penyimpanan file tersedia lalu coba lagi." } }, { status: 503 });
  }
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Pratinjau foto untuk admin (semua status produk). Hanya kunci di folder merchandise/ yang dilayani. */
export async function GET(request: Request) {
  const actor = await getCurrentActor();
  if (!actor || !STAFF_ROLES.includes(actor.role)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const key = new URL(request.url).searchParams.get("key") ?? "";
  if (!/^merchandise\/[\w.-]+$/.test(key)) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  try {
    const blob = await get(key, { access: "private" });
    if (!blob || blob.statusCode !== 200 || !IMAGE_TYPES.includes(blob.blob.contentType ?? "")) {
      return Response.json({ error: "NOT_FOUND" }, { status: 404 });
    }
    return new Response(blob.stream, {
      headers: { "Content-Type": blob.blob.contentType!, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300" },
    });
  } catch {
    return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  }
}
