import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { invalidState, notFound } from "@/server/lib/errors";
import { notify } from "@/server/modules/notifications/service";
import { markPaid } from "./service";

/**
 * Kasus "sudah bayar" untuk tagihan kedaluwarsa (opsi B).
 * - Bukti hanya membuat kasus masuk antrean admin. Status pembayaran TIDAK berubah dari sini.
 * - Persetujuan memakai markPaid yang sama dengan pembayaran normal (termasuk pengaman pembayaran ganda).
 * - Pendaftaran tidak aktif sebelum admin menyetujui.
 */

/** Kunci advisory yang sama dengan markPaid, supaya keputusan tidak berjalan bersamaan dengan pembayaran lain. */
const REGISTRATION_LOCK = 781001;

export const expiredCaseDecisionSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("APPROVE"), note: z.string().trim().min(5, "Catatan persetujuan minimal 5 karakter.").max(500) }),
  z.object({ decision: z.literal("REJECT"), note: z.string().trim().min(5, "Alasan penolakan minimal 5 karakter.").max(500) }),
]);

export const EXPIRED_PROOF_PREFIX = "payment-expiry-proofs";

/** Peserta mengirim bukti untuk tagihan kedaluwarsa miliknya. Dipanggil setelah berkas tersimpan di storage. */
export async function recordExpiredCaseProof(actor: Actor, paymentId: string, input: { fileKey: string; idempotencyKey: string }) {
  return db.$transaction(async (tx) => {
    const seen = await tx.payment.findUnique({ where: { id: paymentId }, select: { registrationId: true, registration: { select: { userId: true } } } });
    if (!seen || seen.registration.userId !== actor.id) throw notFound("Pembayaran");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${seen.registrationId}, ${REGISTRATION_LOCK}))`;
    const p = await tx.payment.findUnique({ where: { id: paymentId }, select: { status: true, expiresAt: true, purpose: true, registrationId: true, expiryCase: true } });
    if (!p) throw notFound("Pembayaran");
    if (p.purpose !== "REGISTRATION") throw invalidState("Pelaporan ini hanya untuk tagihan pendaftaran.");
    const now = new Date();
    // Tagihan PENDING/PROCESSING yang sudah lewat batas dianggap kedaluwarsa (status database diperbarui di sini).
    const lapsed = (p.status === "PENDING" || p.status === "PROCESSING") && p.expiresAt.getTime() <= now.getTime();
    if (p.status !== "EXPIRED" && !lapsed) throw invalidState("Pelaporan ini hanya tersedia untuk tagihan yang sudah kedaluwarsa.");
    if (lapsed) {
      const marked = await tx.payment.updateMany({ where: { id: paymentId, status: p.status }, data: { status: "EXPIRED" } });
      if (marked.count === 1) await tx.paymentStatusHistory.create({ data: { paymentId, previous: p.status, status: "EXPIRED", method: "MANUAL", note: "Batas waktu tagihan habis (ditandai saat peserta melapor sudah membayar)." } });
    }
    const c = p.expiryCase;
    if (c?.status === "APPROVED") throw invalidState("Tagihan ini sudah disetujui admin.");
    if (c?.status === "AWAITING_REVIEW" && c.proofUploadKey === input.idempotencyKey) return { caseId: c.id, caseStatus: c.status, duplicate: true as const };

    const blocking = await tx.payment.findFirst({
      where: { registrationId: p.registrationId, purpose: "REGISTRATION", id: { not: paymentId }, status: { in: ["PAID", "PENDING_VERIFICATION"] } },
      select: { status: true },
    });
    if (blocking?.status === "PAID") throw invalidState("Pendaftaranmu sudah lunas lewat tagihan lain. Tagihan kedaluwarsa ini tidak perlu dibayar lagi.");
    if (blocking) throw invalidState("Bukti untuk tagihan lain sedang diverifikasi panitia. Tunggu hasilnya terlebih dahulu.");

    const saved = await tx.paymentExpiryCase.upsert({
      where: { paymentId },
      create: { paymentId, status: "AWAITING_REVIEW", proofFileKey: input.fileKey, proofUploadedAt: now, proofUploadKey: input.idempotencyKey },
      update: { status: "AWAITING_REVIEW", proofFileKey: input.fileKey, proofUploadedAt: now, proofUploadKey: input.idempotencyKey, reviewedById: null, reviewedAt: null, reviewNote: null },
    });
    await tx.paymentStatusHistory.create({
      data: {
        paymentId,
        actorUserId: actor.id,
        previous: "EXPIRED",
        status: "EXPIRED",
        method: "MANUAL",
        note: JSON.stringify({ action: "LATE_PROOF_UPLOADED", previousFileKey: c?.proofFileKey ?? null, fileKey: input.fileKey, uploadedAt: now.toISOString() }),
      },
    });
    await writeAudit(tx, { actor, action: "PAYMENT.EXPIRED_CASE_SUBMIT", entityType: "payment_expiry_cases", entityId: saved.id, before: { status: c?.status ?? null }, after: { status: "AWAITING_REVIEW", paymentId } });
    return { caseId: saved.id, caseStatus: saved.status, duplicate: false as const };
  });
}

const caseInclude = {
  payment: {
    select: {
      id: true,
      invoiceNumber: true,
      amount: true,
      status: true,
      createdAt: true,
      expiresAt: true,
      registration: {
        select: {
          id: true,
          registrationType: true,
          status: true,
          fullNameSnapshot: true,
          schoolNameSnapshot: true,
          user: { select: { name: true, email: true } },
          competition: { select: { name: true } },
          payments: {
            where: { purpose: "REGISTRATION" },
            orderBy: { createdAt: "desc" as const },
            select: { id: true, invoiceNumber: true, amount: true, status: true, createdAt: true, expiresAt: true, paidAt: true, manualProofFileKey: true },
          },
        },
      },
    },
  },
} as const;

type CaseRow = Prisma.PaymentExpiryCaseGetPayload<{ include: typeof caseInclude }>;

function caseView(row: CaseRow) {
  const { payment, proofFileKey, ...rest } = row;
  return {
    ...rest,
    hasProof: Boolean(proofFileKey),
    payment: {
      id: payment.id,
      invoiceNumber: payment.invoiceNumber,
      amount: payment.amount.toString(),
      status: payment.status,
      createdAt: payment.createdAt,
      expiresAt: payment.expiresAt,
      registration: {
        id: payment.registration.id,
        registrationType: payment.registration.registrationType,
        status: payment.registration.status,
        fullName: payment.registration.fullNameSnapshot,
        school: payment.registration.schoolNameSnapshot,
        account: payment.registration.user,
        competition: payment.registration.competition.name,
        payments: payment.registration.payments.map(({ manualProofFileKey, amount, ...item }) => ({
          ...item,
          amount: amount.toString(),
          hasProof: Boolean(manualProofFileKey),
        })),
      },
    },
  };
}

/** Antrean admin: kasus tagihan kedaluwarsa, terpisah dari daftar pembayaran normal. */
export async function listExpiredCases(status: "AWAITING_REVIEW" | "REJECTED" | "APPROVED" = "AWAITING_REVIEW") {
  const rows = await db.paymentExpiryCase.findMany({ where: { status }, orderBy: { createdAt: "asc" }, take: 200, include: caseInclude });
  return rows.map(caseView);
}

export async function getExpiredCase(caseId: string) {
  const row = await db.paymentExpiryCase.findUnique({ where: { id: caseId }, include: caseInclude });
  if (!row) throw notFound("Kasus");
  const history = await db.paymentStatusHistory.findMany({
    where: { paymentId: row.paymentId },
    orderBy: { createdAt: "asc" },
    select: { previous: true, status: true, method: true, note: true, createdAt: true, actor: { select: { name: true, role: true } } },
  });
  return { ...caseView(row), history };
}

/** Keputusan admin. Persetujuan lewat markPaid; penolakan hanya mengubah status kasus, bukan status pembayaran. */
export async function decideExpiredCase(actor: Actor, caseId: string, raw: unknown) {
  const input = expiredCaseDecisionSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const seen = await tx.paymentExpiryCase.findUnique({ where: { id: caseId }, select: { payment: { select: { registrationId: true } } } });
    if (!seen) throw notFound("Kasus");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${seen.payment.registrationId}, ${REGISTRATION_LOCK}))`;
    const current = await tx.paymentExpiryCase.findUnique({
      where: { id: caseId },
      select: { id: true, status: true, proofFileKey: true, paymentId: true, payment: { select: { id: true, registrationId: true, status: true, invoiceNumber: true, registration: { select: { userId: true } } } } },
    });
    if (!current) throw notFound("Kasus");
    if (current.status !== "AWAITING_REVIEW") throw invalidState("Kasus ini sudah diputuskan. Muat ulang halaman.");
    const now = new Date();
    const { payment } = current;

    if (input.decision === "REJECT") {
      const changed = await tx.paymentExpiryCase.updateMany({ where: { id: caseId, status: "AWAITING_REVIEW" }, data: { status: "REJECTED", reviewedById: actor.id, reviewedAt: now, reviewNote: input.note } });
      if (changed.count !== 1) throw invalidState("Kasus sudah berubah. Muat ulang halaman.");
      await tx.paymentStatusHistory.create({ data: { paymentId: payment.id, actorUserId: actor.id, previous: "EXPIRED", status: "EXPIRED", method: "MANUAL", note: `Kasus tagihan kedaluwarsa ditolak: ${input.note}` } });
      await writeAudit(tx, { actor, action: "PAYMENT.EXPIRED_CASE_REJECT", entityType: "payment_expiry_cases", entityId: caseId, before: { status: "AWAITING_REVIEW" }, after: { status: "REJECTED" }, reason: input.note });
      await notify(tx, payment.registration.userId, "PAYMENT_REJECTED", `Bukti pembayaran tagihan kedaluwarsa ${payment.invoiceNumber} ditolak: ${input.note}. Kamu dapat mengunggah ulang bukti yang benar.`);
      return { status: "REJECTED" as const, reason: input.note };
    }

    // APPROVE: pengaman pembayaran ganda dicek sebelum markPaid dipanggil.
    const blocker = await tx.payment.findFirst({
      where: { registrationId: payment.registrationId, purpose: "REGISTRATION", id: { not: payment.id }, status: { in: ["PAID", "PENDING_VERIFICATION"] } },
      select: { status: true },
    });
    if (blocker?.status === "PAID") {
      throw invalidState("Pendaftaran ini sudah lunas lewat tagihan lain. Tagihan kedaluwarsa ini tidak boleh diproses sebagai pembayaran kedua; tolak kasus ini dengan catatan.");
    }
    if (blocker) throw invalidState("Ada bukti tagihan lain yang sedang diverifikasi. Selesaikan dulu bukti tersebut.");
    if (!current.proofFileKey) throw invalidState("Berkas bukti tidak tersedia.");

    const paid = await markPaid(tx, payment.id, { method: "MANUAL", paidAt: now, verifiedBy: actor, proofFileKey: current.proofFileKey, reason: `Kasus tagihan kedaluwarsa disetujui: ${input.note}` });
    if (!paid) {
      // markPaid sudah mencatat anomali (mis. nominal tidak cocok). Kasus tetap menunggu keputusan admin.
      const after = await tx.payment.findUnique({ where: { id: payment.id }, select: { failureReason: true } });
      return { status: "ANOMALY" as const, reason: after?.failureReason ?? "Pembayaran tidak dapat diproses." };
    }

    // Tagihan terbuka lain untuk pendaftaran ini tidak diperlukan lagi setelah lunas.
    const openOthers = await tx.payment.findMany({
      where: { registrationId: payment.registrationId, purpose: "REGISTRATION", id: { not: payment.id }, status: { in: ["PENDING", "PROCESSING", "REJECTED"] } },
      select: { id: true, status: true },
    });
    for (const other of openOthers) {
      const closed = await tx.payment.updateMany({ where: { id: other.id, status: other.status }, data: { status: "CANCELLED" } });
      if (closed.count !== 1) continue;
      await tx.paymentStatusHistory.create({ data: { paymentId: other.id, actorUserId: actor.id, previous: other.status, status: "CANCELLED", method: "MANUAL", note: "Ditutup: tagihan kedaluwarsa yang dibayar telah disetujui admin." } });
    }

    await tx.paymentExpiryCase.update({ where: { id: caseId }, data: { status: "APPROVED", reviewedById: actor.id, reviewedAt: now, reviewNote: input.note } });
    await writeAudit(tx, { actor, action: "PAYMENT.EXPIRED_CASE_APPROVE", entityType: "payment_expiry_cases", entityId: caseId, before: { status: "AWAITING_REVIEW" }, after: { status: "APPROVED", paymentId: payment.id }, reason: input.note });
    return { status: "PAID" as const };
  });
}
