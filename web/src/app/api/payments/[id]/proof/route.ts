import { randomUUID } from "node:crypto";
import { get, put } from "@/server/lib/blob";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { paymentStatusAfterProofSubmit, paymentStatusAfterProofUpload, proofBlockReason, type ProofBlockReason } from "@/server/modules/payments/policies";
import { logProofRejection } from "@/server/modules/payments/proof-diagnostics";
import { isValidPaymentProofFile } from "@/lib/payment-proof";
import { markReferralPendingVerification } from "@/server/modules/affiliate/service";

export const runtime = "nodejs";
const MAX_SIZE = 4 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Kesalahan status yang terdeteksi di dalam transaksi database; alasannya dibaca ulang saat dibalas. */
class ProofStateError extends Error {
  constructor(readonly reason: ProofBlockReason | "STATE_CHANGED") {
    super(reason);
  }
}

const REASON_MESSAGES: Record<ProofBlockReason | "STATE_CHANGED", string> = {
  PAYMENT_EXPIRED: "Batas waktu pembayaran untuk tagihan ini sudah habis. Buat tagihan QRIS baru di bagian Tagihan VIP, lalu kirim bukti untuk tagihan baru.",
  PAYMENT_ALREADY_SUBMITTED: "Bukti untuk tagihan ini sudah dikirim dan sedang menunggu verifikasi panitia.",
  PAYMENT_PAID: "Tagihan ini sudah lunas. Tidak perlu mengirim bukti lagi.",
  PAYMENT_FINAL: "Tagihan ini sudah tidak aktif. Buat tagihan baru bila masih diperlukan.",
  STATE_CHANGED: "Status tagihan berubah saat bukti diproses. Muat ulang halaman, lalu coba lagi.",
};

function rejectConflict(reason: ProofBlockReason | "STATE_CHANGED", log: { route: "UPLOAD" | "SUBMIT"; checkpoint: string; paymentId: string; paymentStatus?: string; expiresAt?: Date }) {
  logProofRejection({ ...log, reason, httpStatus: 409 });
  return Response.json({ error: { code: reason, message: REASON_MESSAGES[reason] } }, { status: 409 });
}

/** Membaca ulang status terkini setelah kegagalan transaksi, supaya alasan yang dikirim akurat. */
async function currentConflictReason(paymentId: string) {
  const latest = await db.payment.findUnique({ where: { id: paymentId }, select: { status: true, expiresAt: true } });
  if (!latest) return "STATE_CHANGED" as const;
  return proofBlockReason(latest.status, latest.expiresAt) ?? ("STATE_CHANGED" as const);
}

async function authorizedPayment(id: string, actor: NonNullable<Awaited<ReturnType<typeof getCurrentActor>>>) {
  const payment = await db.payment.findUnique({ where: { id }, include: { registration: { select: { userId: true } } } });
  if (!payment) return { error: new Response("Not found", { status: 404 }) };
  const owner = actor.role === "PARTICIPANT" && actor.id === payment.registration.userId;
  if (!owner && !STAFF_ROLES.includes(actor.role)) return { error: new Response("Forbidden", { status: 403 }) };
  return { payment };
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await context.params;
  const result = await authorizedPayment(id, actor);
  if (result.error) return result.error;
  const requestedKey = new URL(_request.url).searchParams.get("fileKey");
  let proofKey = result.payment.manualProofFileKey;
  if (requestedKey) {
    const histories = await db.paymentStatusHistory.findMany({ where: { paymentId: id }, select: { note: true } });
    const known = histories.some(({ note }) => {
      try {
        const entry = JSON.parse(note ?? "null") as { action?: string; fileKey?: string; previousFileKey?: string } | null;
        return entry?.action === "PROOF_UPLOADED" && (entry.fileKey === requestedKey || entry.previousFileKey === requestedKey);
      } catch { return false; }
    });
    if (!known || !requestedKey.startsWith(`payment-proofs/${result.payment.registration.userId}/${id}/`)) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
    proofKey = requestedKey;
  }
  if (!proofKey) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  const blob = await get(proofKey, { access: "private" });
  if (!blob) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  return new Response(blob.stream, { headers: { "Content-Type": blob.blob.contentType ?? "application/octet-stream", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (actor.role !== "PARTICIPANT") return Response.json({ error: { code: "FORBIDDEN", message: "Hanya pemilik transaksi yang dapat mengelola bukti." } }, { status: 403 });
  const { id } = await context.params;
  const result = await authorizedPayment(id, actor);
  if (result.error) return result.error;

  const form = await request.formData().catch(() => null);
  const intent = form?.get("intent");
  if (intent !== "UPLOAD" && intent !== "SUBMIT") {
    logProofRejection({ route: "UPLOAD", checkpoint: "intent", reason: "INVALID_INTENT", httpStatus: 422, paymentId: id });
    return Response.json({ error: { code: "VALIDATION", message: "Aksi bukti pembayaran tidak valid." } }, { status: 422 });
  }

  if (intent === "UPLOAD") {
    const idempotencyKey = form?.get("idempotencyKey");
    if (typeof idempotencyKey !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
      logProofRejection({ route: "UPLOAD", checkpoint: "idempotency-key", reason: "INVALID_IDEMPOTENCY_KEY", httpStatus: 422, paymentId: id });
      return Response.json({ error: { code: "VALIDATION", message: "Kunci idempotensi upload tidak valid." } }, { status: 422 });
    }
    const file = form?.get("file");
    if (!(file instanceof File) || !allowedTypes.has(file.type) || !(await isValidPaymentProofFile(file))) {
      logProofRejection({ route: "UPLOAD", checkpoint: "file", reason: "FILE_INVALID", httpStatus: 422, paymentId: id });
      return Response.json({ error: { code: "VALIDATION", message: "Bukti harus gambar JPEG, PNG, atau WebP yang valid dan maksimal 4 MB." } }, { status: 422 });
    }

    const type = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
    const pre = result.payment;
    if (pre.manualProofUploadKey === idempotencyKey && pre.manualProofFileKey) {
      return Response.json({ status: pre.status, uploaded: true, submitted: false, duplicate: true, message: "Bukti tersimpan. Tekan Submit Bukti Pembayaran untuk mengirimkannya ke panitia." });
    }
    const preReason = proofBlockReason(pre.status, pre.expiresAt);
    if (preReason) return rejectConflict(preReason, { route: "UPLOAD", checkpoint: "precheck", paymentId: id, paymentStatus: pre.status, expiresAt: pre.expiresAt });

    // Unggah file DI LUAR transaksi: upload lambat tidak boleh menahan kunci/koneksi DB.
    let uploaded;
    try {
      uploaded = await put(`payment-proofs/${actor.id}/${id}/${randomUUID()}.${type}`, file, { access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: file.type, cacheControlMaxAge: 60 });
    } catch (error) {
      logProofRejection({ route: "UPLOAD", checkpoint: "storage-put", reason: error instanceof Error ? error.name : "STORAGE_ERROR", httpStatus: 503, paymentId: id, paymentStatus: pre.status, expiresAt: pre.expiresAt });
      return Response.json({ error: { code: "UPLOAD_FAILED", message: "Bukti gagal diunggah ke penyimpanan. Coba lagi beberapa saat." } }, { status: 503 });
    }
    try {
      const outcome = await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 552103))`;
        const current = await tx.payment.findUnique({ where: { id }, select: { status: true, expiresAt: true, manualProofFileKey: true, manualProofUploadedAt: true, manualProofUploadKey: true, registration: { select: { userId: true } } } });
        if (!current || current.registration.userId !== actor.id) throw new ProofStateError("STATE_CHANGED");
        if (current.manualProofUploadKey === idempotencyKey && current.manualProofFileKey) return { status: current.status, duplicate: true };
        const reason = proofBlockReason(current.status, current.expiresAt);
        if (reason) throw new ProofStateError(reason);
        const changed = await tx.payment.updateMany({ where: { id, status: current.status, ...(current.status === "REJECTED" ? {} : { expiresAt: { gt: new Date() } }) }, data: { manualProofFileKey: uploaded.pathname, manualProofUploadedAt: new Date(), manualProofUploadKey: idempotencyKey } });
        if (changed.count !== 1) throw new ProofStateError("STATE_CHANGED");
        await tx.paymentStatusHistory.create({
          data: {
            paymentId: id,
            actorUserId: actor.id,
            previous: current.status,
            status: current.status,
            method: "MANUAL",
            note: JSON.stringify({ action: "PROOF_UPLOADED", previousFileKey: current.manualProofFileKey, fileKey: uploaded.pathname, uploadedAt: new Date().toISOString() }),
          },
        });
        await writeAudit(tx, { actor, action: "PAYMENT.PROOF_UPLOAD", entityType: "payments", entityId: id, before: { status: current.status, proofPresent: Boolean(current.manualProofFileKey) }, after: { status: current.status, proofUploaded: true } });
        return { status: paymentStatusAfterProofUpload(current.status), duplicate: false };
      });
      return Response.json({ status: outcome.status, uploaded: true, submitted: false, duplicate: outcome.duplicate, message: "Bukti tersimpan. Tekan Submit Bukti Pembayaran untuk mengirimkannya ke panitia." });
    } catch (error) {
      const reason = error instanceof ProofStateError ? await currentConflictReason(id) : "STATE_CHANGED";
      return rejectConflict(reason, { route: "UPLOAD", checkpoint: "transaction", paymentId: id, paymentStatus: pre.status, expiresAt: pre.expiresAt });
    }
  }

  // ---- SUBMIT
  const payment = result.payment;
  if (payment.status === "PENDING_VERIFICATION" && payment.manualProofFileKey) {
    // Submit ganda (mis. klik dua kali) tidak dianggap error: bukti sudah berada di antrean verifikasi.
    return Response.json({ status: payment.status, submitted: true, duplicate: true, message: "Bukti terkirim dan menunggu verifikasi panitia." });
  }
  const submitReason = proofBlockReason(payment.status, payment.expiresAt);
  if (submitReason) return rejectConflict(submitReason, { route: "SUBMIT", checkpoint: "precheck", paymentId: id, paymentStatus: payment.status, expiresAt: payment.expiresAt });
  if (payment.manualProofUploadedAt === null || !payment.manualProofFileKey) {
    logProofRejection({ route: "SUBMIT", checkpoint: "no-staged-proof", reason: "PROOF_NOT_UPLOADED", httpStatus: 422, paymentId: id, paymentStatus: payment.status, expiresAt: payment.expiresAt });
    return Response.json({ error: { code: "VALIDATION", message: "Unggah bukti pembayaran yang valid sebelum submit." } }, { status: 422 });
  }
  if (!payment.manualProofFileKey.startsWith(`payment-proofs/${actor.id}/${id}/`)) {
    logProofRejection({ route: "SUBMIT", checkpoint: "file-key-owner", reason: "FILE_KEY_MISMATCH", httpStatus: 422, paymentId: id, paymentStatus: payment.status });
    return Response.json({ error: { code: "VALIDATION", message: "File bukti tidak valid. Unggah ulang bukti pembayaran." } }, { status: 422 });
  }

  // File sudah divalidasi (tipe, ukuran, signature) saat UPLOAD. Pengecekan ulang di sini
  // hanya lapisan tambahan: bila penyimpanan sedang gangguan, jangan gagalkan submit peserta.
  let blob: Awaited<ReturnType<typeof get>> = null;
  let storageDown = false;
  try {
    blob = await get(payment.manualProofFileKey, { access: "private" });
  } catch (error) {
    storageDown = true;
    console.error("[payment-proof] stored blob check skipped", error instanceof Error ? error.message : error);
  }
  if (!storageDown && (!blob || !allowedTypes.has(blob.blob.contentType ?? "") || blob.blob.size === null || blob.blob.size < 1 || blob.blob.size > MAX_SIZE)) {
    logProofRejection({ route: "SUBMIT", checkpoint: "stored-blob", reason: blob ? "STORED_FILE_INVALID" : "STORED_FILE_MISSING", httpStatus: 422, paymentId: id, paymentStatus: payment.status });
    return Response.json({ error: { code: "VALIDATION", message: "File bukti tidak tersedia atau tidak valid. Unggah ulang bukti pembayaran." } }, { status: 422 });
  }
  if (blob) {
    const bytes = Buffer.from(await new Response(blob.stream).arrayBuffer());
    const proofFile = { type: blob.blob.contentType!, size: bytes.byteLength, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer };
    if (!(await isValidPaymentProofFile(proofFile))) {
      logProofRejection({ route: "SUBMIT", checkpoint: "stored-signature", reason: "STORED_SIGNATURE_INVALID", httpStatus: 422, paymentId: id, paymentStatus: payment.status });
      return Response.json({ error: { code: "VALIDATION", message: "Isi file bukti tidak valid. Unggah ulang bukti pembayaran." } }, { status: 422 });
    }
  }

  try {
    const status = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 552103))`;
      const current = await tx.payment.findUnique({ where: { id }, select: { status: true, expiresAt: true, manualProofFileKey: true, manualProofUploadedAt: true, registrationId: true, registration: { select: { userId: true } } } });
      if (!current || current.registration.userId !== actor.id) throw new ProofStateError("STATE_CHANGED");
      if (current.status === "PENDING_VERIFICATION" && current.manualProofFileKey === payment.manualProofFileKey) return current.status;
      const submittedStatus = paymentStatusAfterProofSubmit(current.status, current.expiresAt, Boolean(current.manualProofUploadedAt));
      if (current.manualProofFileKey !== payment.manualProofFileKey || !current.manualProofUploadedAt || !submittedStatus) {
        throw new ProofStateError(proofBlockReason(current.status, current.expiresAt) ?? "STATE_CHANGED");
      }
      const changed = await tx.payment.updateMany({ where: { id, status: current.status, manualProofFileKey: payment.manualProofFileKey, manualProofUploadedAt: { not: null } }, data: { status: submittedStatus } });
      if (changed.count !== 1) throw new ProofStateError("STATE_CHANGED");
      await tx.paymentStatusHistory.create({ data: { paymentId: id, actorUserId: actor.id, previous: current.status, status: submittedStatus, method: "MANUAL", note: current.status === "REJECTED" ? "Bukti pembayaran baru disubmit ulang peserta." : "Peserta mensubmit bukti QRIS; menunggu verifikasi admin." } });
      await markReferralPendingVerification(tx, current.registrationId);
      await writeAudit(tx, { actor, action: "PAYMENT.PROOF_SUBMIT", entityType: "payments", entityId: id, before: { status: current.status }, after: { status: submittedStatus, proofPresent: true } });
      return submittedStatus;
    });
    return Response.json({ status, submitted: true, message: "Bukti terkirim dan menunggu verifikasi panitia." });
  } catch (error) {
    const reason = error instanceof ProofStateError ? await currentConflictReason(id) : "STATE_CHANGED";
    return rejectConflict(reason, { route: "SUBMIT", checkpoint: "transaction", paymentId: id, paymentStatus: payment.status, expiresAt: payment.expiresAt });
  }
}
