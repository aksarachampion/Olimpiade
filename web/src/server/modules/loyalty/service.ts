import "server-only";
import { z } from "zod";
import type { Actor } from "@/server/auth/session";
import { db, type Tx } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, notFound } from "@/server/lib/errors";

/**
 * Poin loyalti berbentuk ledger: saldo = SUM(delta). Tidak ada UPDATE/DELETE;
 * koreksi dilakukan dengan transaksi pembalik. Sumber poin final menunggu DEC-15.
 */

/** Beri poin secara idempoten (kunci yang sama tidak akan memberi poin dua kali). */
export async function awardPoints(
  client: Tx,
  input: {
    userId: string;
    delta: number;
    sourceType: string;
    sourceRef?: string;
    reason: string;
    idempotencyKey: string;
    createdById?: string;
    reversesTransactionId?: bigint;
  },
) {
  const existing = await client.loyaltyTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (existing) return existing;
  // ON CONFLICT DO NOTHING semantics prevent two concurrent activations from
  // turning the same account-level bonus into a failed transaction.
  await client.loyaltyTransaction.createMany({ data: [input], skipDuplicates: true });
  return client.loyaltyTransaction.findUniqueOrThrow({ where: { idempotencyKey: input.idempotencyKey } });
}

export async function awardVerifiedMerchandisePurchase(
 client: Tx,
 input: { userId: string; packageCode: "PRIME" | "ELITE"; transactionId: string },
) {
 const points = input.packageCode === "PRIME" ? 5 : 3;
 return awardPoints(client, {
   userId: input.userId,
   delta: points,
   sourceType: input.packageCode === "PRIME" ? "MERCHANDISE_PRIME" : "MERCHANDISE_ELITE",
   sourceRef: input.transactionId,
   reason: `Pembelian merchandise Paket ${input.packageCode === "PRIME" ? "1 (Prime)" : "2 (Elite)"} berhasil tervalidasi.`,
   idempotencyKey: `merchandise:${input.packageCode}:${input.transactionId}`,
 });
}

export async function getBalance(userId: string) {
  const agg = await db.loyaltyTransaction.aggregate({ where: { userId }, _sum: { delta: true } });
  return agg._sum.delta ?? 0;
}

export async function listHistory(userId: string, take = 50) {
  return db.loyaltyTransaction.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take });
}

export const adjustSchema = z.object({
  userId: z.string().uuid(),
  delta: z.number().int().refine((v) => v !== 0, "Jumlah poin tidak boleh 0"),
  reason: z.string().trim().min(5, "Alasan minimal 5 karakter"),
  requestId: z.string().min(8), // dari form, mencegah klik ganda
});

/** Penyesuaian manual oleh panitia (wajib alasan, ber-audit). */
export async function adjustPoints(actor: Actor, raw: unknown) {
  const input = adjustSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const owner = await tx.user.findUnique({ where: { id: input.userId }, select: { role: true } });
    if (!owner || owner.role !== "PARTICIPANT") throw notFound("Peserta");
    if (input.delta < 0) {
      const balance = (await tx.loyaltyTransaction.aggregate({ where: { userId: input.userId }, _sum: { delta: true } }))._sum.delta ?? 0;
      if (balance + input.delta < 0) throw new AppError("VALIDATION", "Saldo poin peserta tidak mencukupi.");
    }
    const trx = await awardPoints(tx, {
      userId: input.userId,
      delta: input.delta,
      sourceType: "ADMIN_ADJUSTMENT",
      reason: input.reason,
      idempotencyKey: `adjust:${input.requestId}`,
      createdById: actor.id,
    });
    await writeAudit(tx, { actor, action: "LOYALTY.ADJUST", entityType: "loyalty_transactions", entityId: String(trx.id), after: trx, reason: input.reason });
    return trx;
  });
}

/** Batalkan transaksi dengan transaksi pembalik. */
export async function reverseTransaction(actor: Actor, transactionId: bigint, reason: string) {
  return db.$transaction(async (tx) => {
    const original = await tx.loyaltyTransaction.findUnique({ where: { id: transactionId } });
    if (!original) throw notFound("Transaksi poin");
    const reversal = await awardPoints(tx, {
      userId: original.userId,
      delta: -original.delta,
      sourceType: "REVERSAL",
      sourceRef: String(original.id),
      reason,
      idempotencyKey: `reverse:${original.id}`,
      createdById: actor.id,
      reversesTransactionId: original.id,
    });
    await writeAudit(tx, { actor, action: "LOYALTY.REVERSE", entityType: "loyalty_transactions", entityId: String(original.id), after: reversal, reason });
    return reversal;
  });
}
