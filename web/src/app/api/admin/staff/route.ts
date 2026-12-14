import { adminRoute } from "@/server/lib/admin-route";
import { listStaff } from "@/server/modules/staff/service";

/** UI-ADM-03 — daftar akun staf (khusus SUPER_ADMIN). */
export async function GET() {
  return adminRoute(["SUPER_ADMIN"], async (actor) => ({
    staff: (await listStaff()).map(({ id, ...u }) => ({ id, ...u, isSelf: id === actor.id })),
  }));
}
