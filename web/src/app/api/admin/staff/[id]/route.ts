import { adminRoute } from "@/server/lib/admin-route";
import { updateStaff } from "@/server/modules/staff/service";

/** Ubah peran/status staf: `{ role?, status?, reason }`. Ber-audit. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return adminRoute(["SUPER_ADMIN"], async (actor) => ({
    user: await updateStaff(actor, (await context.params).id, await request.json().catch(() => ({}))),
  }));
}
