import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { notFound } from "@/server/lib/errors";
import { getRankingRunPreview } from "@/server/modules/ranking/admin-view";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pratinjau satu run ranking (peringkat, nilai, durasi, medal, pemisah seri). */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return adminRoute(STAFF_ROLES, async (actor) => {
    const { id } = await context.params;
    if (!UUID.test(id)) throw notFound("Ranking");
    return getRankingRunPreview(actor.id, id);
  });
}
