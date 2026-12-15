import { randomUUID } from "node:crypto";
import { put } from "@/server/lib/blob";
import { getCurrentActor } from "@/server/auth/session";
import { setSetting } from "@/server/lib/settings";
import { removeStaticQris, resolveStaticQris } from "@/server/modules/payments/static-qris";
import { isValidPaymentProofFile } from "@/lib/payment-proof";

export const runtime = "nodejs";

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: "Silakan masuk." }, { status: 401 });
  if (actor.role !== "SUPER_ADMIN") return Response.json({ error: "Akses khusus Super Admin." }, { status: 403 });
  const source = await resolveStaticQris();
  // source: "upload" = unggahan Super Admin, "public" = berkas bawaan public/qris.jpeg, null = belum ada / sudah dihapus.
  return Response.json({ configured: source !== null, source: source?.kind ?? null, imageUrl: "/api/payments/qris" });
}

export async function POST(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: "Silakan masuk." }, { status: 401 });
  if (actor.role !== "SUPER_ADMIN") return Response.json({ error: "Akses khusus Super Admin." }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const reason = form?.get("reason");
  if (!(file instanceof File) || typeof reason !== "string" || reason.trim().length < 3) {
    return Response.json({ error: "Pilih gambar QRIS dan isi alasan perubahan untuk audit." }, { status: 422 });
  }
  if (!(await isValidPaymentProofFile(file))) {
    return Response.json({ error: "QRIS harus gambar JPEG, PNG, atau WebP yang valid, maksimal 4 MB." }, { status: 422 });
  }
  const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
  try {
    const blob = await put(`payment-settings/static-qris/${randomUUID()}.${ext}`, file, {
      access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: file.type, cacheControlMaxAge: 60,
    });
    await setSetting(actor, "payment.static_qris_file_key", blob.pathname, reason.trim());
    return Response.json({ configured: true, imageUrl: "/api/payments/qris" });
  } catch {
    return Response.json({ error: "QRIS gagal disimpan. Pastikan penyimpanan file tersedia lalu coba lagi." }, { status: 503 });
  }
}

/** "Hapus QRIS": QRIS dinyatakan tidak tersedia sampai gambar baru diunggah. Wajib alasan; ber-audit. */
export async function DELETE(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: "Silakan masuk." }, { status: 401 });
  if (actor.role !== "SUPER_ADMIN") return Response.json({ error: "Akses khusus Super Admin." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { reason?: unknown } | null;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 3 || reason.length > 500) return Response.json({ error: "Isi alasan penghapusan QRIS (3–500 karakter) untuk audit." }, { status: 422 });
  try {
    return Response.json(await removeStaticQris(actor, reason));
  } catch {
    return Response.json({ error: "QRIS gagal dihapus. Coba lagi." }, { status: 500 });
  }
}
