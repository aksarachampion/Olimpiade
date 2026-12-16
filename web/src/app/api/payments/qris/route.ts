import { get } from "@/server/lib/blob";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { readPublicStaticQris, resolveStaticQris } from "@/server/modules/payments/static-qris";

const HEADERS = { "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "private, no-store" };
const UNAVAILABLE = { error: { code: "NOT_FOUND", message: "QRIS belum tersedia, hubungi panitia." } };

/** QRIS statis: pakai pengaturan Super Admin bila ada, jika tidak pakai berkas di folder public. 404 bila QRIS dihapus/belum ada. */
export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (actor.role !== "PARTICIPANT" && !STAFF_ROLES.includes(actor.role)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const source = await resolveStaticQris();
  if (source?.kind === "upload") {
    const blob = await get(source.key, { access: "private" }).catch(() => null);
    if (!blob || blob.statusCode !== 200 || !["image/jpeg", "image/png", "image/webp"].includes(blob.blob.contentType ?? "")) return Response.json(UNAVAILABLE, { status: 404 });
    return new Response(blob.stream, { headers: { ...HEADERS, "Content-Type": blob.blob.contentType! } });
  }
  const file = source?.kind === "public" ? await readPublicStaticQris() : null;
  if (!file) return Response.json(UNAVAILABLE, { status: 404 });
  return new Response(new Uint8Array(file), { headers: { ...HEADERS, "Content-Type": "image/jpeg" } });
}
