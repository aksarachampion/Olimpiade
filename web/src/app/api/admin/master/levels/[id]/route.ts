import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { deleteLevel, saveLevel } from "@/server/modules/master/service";

/** Simpan jenjang (kode, nama, urutan, aktif). Ber-audit. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return adminRoute(STAFF_ROLES, async (actor) => ({ level: await saveLevel(actor, await request.json().catch(() => ({})), (await context.params).id) }));
}

/** Hapus jenjang tambahan yang belum dipakai. 4 jenjang dasar ditolak. Ber-audit. */
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  return adminRoute(STAFF_ROLES, async (actor) => deleteLevel(actor, (await context.params).id));
}
