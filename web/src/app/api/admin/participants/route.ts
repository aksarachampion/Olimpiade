import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute, searchParamsObject } from "@/server/lib/admin-route";
import { listParticipants } from "@/server/modules/participants/service";

/** UI-ADM-02 — daftar peserta (cari + filter status + paginasi di server). */
export async function GET(request: Request) {
  return adminRoute(STAFF_ROLES, () => listParticipants(searchParamsObject(request)));
}
