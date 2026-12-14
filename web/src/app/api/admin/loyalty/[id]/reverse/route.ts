import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { AppError } from "@/server/lib/errors";
import { reverseTransaction } from "@/server/modules/loyalty/service";

const schema = z.object({ reason: z.string().trim().min(5, "Alasan minimal 5 karakter").max(500) });

/** Batalkan transaksi poin dengan transaksi pembalik (ledger tidak pernah diubah). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return adminRoute(STAFF_ROLES, async (actor) => {
    const { id } = await context.params;
    if (!/^\d{1,18}$/.test(id)) throw new AppError("NOT_FOUND", "Transaksi poin tidak ditemukan.");
    const { reason } = schema.parse(await request.json().catch(() => ({})));
    return { transaction: await reverseTransaction(actor, BigInt(id), reason) };
  }, 201);
}
