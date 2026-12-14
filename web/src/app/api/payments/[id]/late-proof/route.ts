import { randomUUID } from "node:crypto";
import { get, put } from "@/server/lib/blob";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorResponse } from "@/server/lib/errors";
import { recordExpiredCaseProof, EXPIRED_PROOF_PREFIX } from "@/server/modules/payments/expiry-cases";
import { isValidPaymentProofFile } from "@/lib/payment-proof";

export const runtime = "nodejs";
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Peserta: kirim bukti untuk tagihan kedaluwarsa miliknya. Staf/peserta pemilik: lihat berkasnya. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (actor.role !== "PARTICIPANT") return Response.json({ error: { code: "FORBIDDEN", message: "Hanya peserta pemilik tagihan yang dapat melaporkan pembayaran." } }, { status: 403 });
  const { id } = await context.params;
  const form = await request.formData().catch(() => null);
  const idempotencyKey = form?.get("idempotencyKey");
  if (typeof idempotencyKey !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    return Response.json({ error: { code: "VALIDATION", message: "Kunci idempotensi tidak valid." } }, { status: 422 });
  }
  const file = form?.get("file");
  if (!(file instanceof File) || !allowedTypes.has(file.type) || !(await isValidPaymentProofFile(file))) {
    return Response.json({ error: { code: "VALIDATION", message: "Bukti harus gambar JPEG, PNG, atau WebP yang valid dan maksimal 4 MB." } }, { status: 422 });
  }
  const owned = await db.payment.findFirst({ where: { id, registration: { userId: actor.id } }, select: { id: true } });
  if (!owned) return Response.json({ error: { code: "NOT_FOUND", message: "Tagihan tidak ditemukan." } }, { status: 404 });

  const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
  let stored;
  try {
    // Berkas disimpan di storage permanen DI LUAR transaksi, lalu dicatat ke database.
    stored = await put(`${EXPIRED_PROOF_PREFIX}/${actor.id}/${id}/${randomUUID()}.${ext}`, file, { access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: file.type, cacheControlMaxAge: 60 });
  } catch {
    return Response.json({ error: { code: "UPLOAD_FAILED", message: "Bukti gagal disimpan ke penyimpanan. Coba lagi beberapa saat." } }, { status: 503 });
  }
  try {
    const result = await recordExpiredCaseProof(actor, id, { fileKey: stored.pathname, idempotencyKey });
    return Response.json({ ...result, message: "Bukti terkirim. Pendaftaranmu belum aktif sampai admin menyetujui pembayaran ini." });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await context.params;
  const payment = await db.payment.findUnique({ where: { id }, select: { registration: { select: { userId: true } }, expiryCase: { select: { proofFileKey: true } } } });
  if (!payment) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  const owner = actor.role === "PARTICIPANT" && actor.id === payment.registration.userId;
  if (!owner && !STAFF_ROLES.includes(actor.role)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const key = payment.expiryCase?.proofFileKey;
  if (!key) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  const blob = await get(key, { access: "private" });
  if (!blob) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  return new Response(blob.stream, { headers: { "Content-Type": blob.blob.contentType ?? "application/octet-stream", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "private, no-store" } });
}
