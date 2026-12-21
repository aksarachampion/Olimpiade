import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { loyaltyOverview } from "@/server/modules/loyalty/admin";
import { adjustPoints } from "@/server/modules/loyalty/service";

/** UI-ADM-18 — leaderboard + ledger terbaru. */
export async function GET() {
  return adminRoute(STAFF_ROLES, () => loyaltyOverview());
}

/**
 * Penyesuaian manual: `{ userId | userIds[], delta, reason, requestId }` (wajib alasan, ber-audit, idempoten per requestId).
 * `userIds` dipakai untuk menambah/mengurangi poin banyak peserta sekaligus.
 */
export async function POST(request: Request) {
  return adminRoute(STAFF_ROLES, async (actor) => {
    const transactions = await adjustPoints(actor, await request.json().catch(() => ({})));
    return { transaction: transactions[0], transactions, count: transactions.length };
  }, 201);
}
