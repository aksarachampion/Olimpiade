import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { listProductsAdmin, saveProduct } from "@/server/modules/merchandise/service";

/** UI-ADM-19 — katalog merchandise (semua status, belum dihapus). */
export async function GET() {
  return adminRoute(STAFF_ROLES, async () => ({ products: await listProductsAdmin() }));
}

export async function POST(request: Request) {
  return adminRoute(STAFF_ROLES, async (actor) => ({ product: await saveProduct(actor, await request.json().catch(() => ({}))) }), 201);
}
