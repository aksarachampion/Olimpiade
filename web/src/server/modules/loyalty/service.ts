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
  /** Satu peserta (lama) atau beberapa peserta sekaligus (penyesuaian massal). */
  userId: z.string().uuid().optional(),
  userIds: z.array(z.string().uuid()).min(1).max(500).optional(),
  delta: z.number().int().refine((v) => v !== 0, "Jumlah poin tidak boleh 0"),
  reason: z.string().trim().min(5, "Alasan minimal 5 karakter"),
  requestId: z.string().min(8), // dari form, mencegah klik ganda
}).refine((v) => !!v.userId || !!v.userIds?.length, { path: ["userIds"], message: "Pilih minimal satu peserta" });

/** Penyesuaian manual oleh panitia (wajib alasan, ber-audit). */
export async function adjustPoints(actor: Actor, raw: unknown) {
  const input = adjustSchema.parse(raw);
  const userIds = [...new Set(input.userIds ?? [input.userId!])];
  const single = userIds.length === 1;
  // Semua-atau-tidak: bila satu peserta gagal (mis. saldo kurang), tidak ada poin yang tercatat.
  return db.$transaction(async (tx) => {
    const owners = await tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, role: true, name: true } });
    const byId = new Map(owners.map((o) => [o.id, o]));
    for (const id of userIds) {
      const owner = byId.get(id);
      if (!owner || owner.role !== "PARTICIPANT") throw notFound("Peserta");
    }
    if (input.delta < 0) {
      const balances = await tx.loyaltyTransaction.groupBy({ by: ["userId"], where: { userId: { in: userIds } }, _sum: { delta: true } });
      const balanceOf = new Map(balances.map((b) => [b.userId, b._sum.delta ?? 0]));
      const short = userIds.filter((id) => (balanceOf.get(id) ?? 0) + input.delta < 0);
      if (short.length) {
        const names = short.slice(0, 5).map((id) => byId.get(id)?.name ?? id).join(", ");
        throw new AppError("VALIDATION", single ? "Saldo poin peserta tidak mencukupi." : `Saldo poin tidak mencukupi untuk ${short.length} peserta: ${names}${short.length > 5 ? ", …" : ""}.`);
      }
    }
    const transactions = [];
    for (const userId of userIds) {
      const trx = await awardPoints(tx, {
        userId,
        delta: input.delta,
        sourceType: "ADMIN_ADJUSTMENT",
        reason: input.reason,
        // Kunci lama dipertahankan untuk satu peserta; massal memakai kunci per peserta.
        idempotencyKey: single ? `adjust:${input.requestId}` : `adjust:${input.requestId}:${userId}`,
        createdById: actor.id,
      });
      await writeAudit(tx, { actor, action: single ? "LOYALTY.ADJUST" : "LOYALTY.ADJUST_BULK", entityType: "loyalty_transactions", entityId: String(trx.id), after: trx, reason: input.reason });
      transactions.push(trx);
    }
    return transactions;
  }, { timeout: 60_000 });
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
