import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { deleteProduct, saveProduct } from "@/server/modules/merchandise/service";

/** Simpan seluruh isian produk (termasuk status DRAFT/ACTIVE/INACTIVE). Ber-audit. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return adminRoute(STAFF_ROLES, async (actor) => ({
    product: await saveProduct(actor, await request.json().catch(() => ({})), (await context.params).id),
  }));
}

/** Hapus produk (soft delete, ber-audit MERCH.DELETE). Hanya permintaan dari situs ini (cek Origin). */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  }
  return adminRoute(STAFF_ROLES, async (actor) => deleteProduct(actor, (await context.params).id));
}
