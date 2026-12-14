import { get } from "@/server/lib/blob";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { getSetting } from "@/server/lib/settings";
import { PUBLIC_STATIC_QRIS_FILE, readPublicStaticQris } from "@/server/modules/payments/static-qris";

const HEADERS = { "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "private, no-store" };

/** QRIS statis: pakai pengaturan Super Admin bila ada, jika tidak pakai berkas di folder public. */
export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (actor.role !== "PARTICIPANT" && !STAFF_ROLES.includes(actor.role)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const fileKey = await getSetting("payment.static_qris_file_key");
  if (fileKey) {
    const blob = await get(fileKey, { access: "private" });
    if (!blob || !["image/jpeg", "image/png", "image/webp"].includes(blob.blob.contentType ?? "")) return Response.json({ error: "Gambar QRIS tidak tersedia." }, { status: 404 });
    return new Response(blob.stream, { headers: { ...HEADERS, "Content-Type": blob.blob.contentType! } });
  }
  const file = await readPublicStaticQris();
  if (!file) return Response.json({ error: `Gambar QRIS (${PUBLIC_STATIC_QRIS_FILE}) belum ada di folder public.` }, { status: 404 });
  return new Response(new Uint8Array(file), { headers: { ...HEADERS, "Content-Type": "image/jpeg" } });
}
