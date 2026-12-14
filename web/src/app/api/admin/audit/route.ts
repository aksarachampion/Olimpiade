import { adminRoute, searchParamsObject } from "@/server/lib/admin-route";
import { listAuditLogs } from "@/server/modules/audit/service";

/** UI-ADM-20 — daftar audit log (khusus SUPER_ADMIN), filter + paginasi di server. */
export async function GET(request: Request) {
  return adminRoute(["SUPER_ADMIN"], () => listAuditLogs(searchParamsObject(request)));
}
