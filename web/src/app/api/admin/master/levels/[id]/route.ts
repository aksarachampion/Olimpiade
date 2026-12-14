import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { saveLevel } from "@/server/modules/master/service";

/** Simpan jenjang (kode, nama, urutan, aktif). Nonaktifkan, bukan hapus. Ber-audit. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return adminRoute(STAFF_ROLES, async (actor) => ({ level: await saveLevel(actor, await request.json().catch(() => ({})), (await context.params).id) }));
}
