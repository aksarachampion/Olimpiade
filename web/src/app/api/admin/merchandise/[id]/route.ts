import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { saveProduct } from "@/server/modules/merchandise/service";

/** Simpan seluruh isian produk (termasuk status DRAFT/ACTIVE/INACTIVE). Ber-audit. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return adminRoute(STAFF_ROLES, async (actor) => ({
    product: await saveProduct(actor, await request.json().catch(() => ({})), (await context.params).id),
  }));
}
