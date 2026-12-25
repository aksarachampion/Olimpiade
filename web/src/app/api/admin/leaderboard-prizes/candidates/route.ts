import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute, searchParamsObject } from "@/server/lib/admin-route";
import { searchPrizeCandidates } from "@/server/modules/ranking/leaderboard-config";

/** Cari calon juara hadiah: `?prizeId=&q=` (nama, email, atau sekolah). */
export async function GET(request: Request) {
  return adminRoute(STAFF_ROLES, () => searchPrizeCandidates(searchParamsObject(request)));
}
