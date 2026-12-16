import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute, searchParamsObject } from "@/server/lib/admin-route";
import { countAudience } from "@/server/modules/notifications/broadcast";

/** Pratinjau jumlah penerima broadcast: ?competitionId=&registrationType=&registrationStatus=&educationLevelId= */
export async function GET(request: Request) {
  return adminRoute(STAFF_ROLES, () => countAudience(searchParamsObject(request)));
}
