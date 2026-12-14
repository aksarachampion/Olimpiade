import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { loyaltyOverview } from "@/server/modules/loyalty/admin";
import { adjustPoints } from "@/server/modules/loyalty/service";

/** UI-ADM-18 — leaderboard + ledger terbaru. */
export async function GET() {
  return adminRoute(STAFF_ROLES, () => loyaltyOverview());
}

/** Penyesuaian manual: `{ userId, delta, reason, requestId }` (wajib alasan, ber-audit, idempoten per requestId). */
export async function POST(request: Request) {
  return adminRoute(STAFF_ROLES, async (actor) => ({ transaction: await adjustPoints(actor, await request.json().catch(() => ({}))) }), 201);
}
