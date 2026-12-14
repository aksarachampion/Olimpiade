import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute, searchParamsObject } from "@/server/lib/admin-route";
import { getEventReport } from "@/server/modules/reports/service";

/** UI-ADM-19 — ringkasan laporan. ?competitionId= (kosong = semua event). */
export async function GET(request: Request) {
  return adminRoute(STAFF_ROLES, () => getEventReport(searchParamsObject(request)));
}
