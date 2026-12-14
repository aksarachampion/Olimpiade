import { db } from "@/server/db";
import { trackClick } from "@/server/modules/merchandise/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tombol "Beli": hitung klik lalu arahkan ke halaman produk di Orderonline.id (DEC-20). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const fallback = new URL("/merchandise", request.url);
  if (!UUID.test(id)) return Response.redirect(fallback, 303);

  const product = await db.merchandiseProduct.findFirst({ where: { id, status: "ACTIVE", deletedAt: null }, select: { id: true } });
  if (!product) return Response.redirect(fallback, 303);

  const checkoutUrl = await trackClick(product.id);
  // Pertahanan berlapis: hanya HTTPS ke Orderonline.id (divalidasi juga saat disimpan).
  let target: URL;
  try {
    target = new URL(checkoutUrl);
  } catch {
    return Response.redirect(fallback, 303);
  }
  const allowed = target.protocol === "https:" && (target.hostname === "orderonline.id" || target.hostname.endsWith(".orderonline.id"));
  return Response.redirect(allowed ? target : fallback, 303);
}
