import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute, searchParamsObject } from "@/server/lib/admin-route";
import { getRankingOverview } from "@/server/modules/ranking/admin-view";

const querySchema = z.object({ competitionId: z.string().uuid().optional() });

/** Daftar jadwal mapel beserta run ranking (versi, status, penghitung, penerbit). Aksi: POST /api/admin/ranking. */
export async function GET(request: Request) {
  return adminRoute(STAFF_ROLES, async (actor) => {
    const q = querySchema.parse(searchParamsObject(request));
    return getRankingOverview(actor.id, q.competitionId);
  });
}
