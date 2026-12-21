import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { deleteSubject, saveSubject } from "@/server/modules/master/service";

/** Simpan mapel. Mapel bawaan cukup dinonaktifkan; mapel tambahan admin boleh diubah namanya. Ber-audit. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return adminRoute(STAFF_ROLES, async (actor) => ({ subject: await saveSubject(actor, await request.json().catch(() => ({})), (await context.params).id) }));
}

/** Hapus mapel tambahan admin yang belum dipakai event/soal. Mapel bawaan ditolak. Ber-audit. */
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  return adminRoute(STAFF_ROLES, async (actor) => deleteSubject(actor, (await context.params).id));
}
