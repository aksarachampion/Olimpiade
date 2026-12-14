import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { saveSubject } from "@/server/modules/master/service";

/** Simpan mapel. Nonaktifkan, bukan hapus. Ber-audit. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return adminRoute(STAFF_ROLES, async (actor) => ({ subject: await saveSubject(actor, await request.json().catch(() => ({})), (await context.params).id) }));
}
