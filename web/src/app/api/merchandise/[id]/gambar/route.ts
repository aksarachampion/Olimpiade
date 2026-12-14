import { get } from "@/server/lib/blob";
import { getCurrentActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { imageKeysOf } from "@/server/modules/merchandise/view";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Foto produk merchandise yang disimpan di Blob privat. Hanya produk ACTIVE. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });

  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  const product = await db.merchandiseProduct.findFirst({
    where: { id, status: "ACTIVE", deletedAt: null },
    select: { imageFileKeys: true },
  });
  if (!product) return Response.json({ error: "NOT_FOUND" }, { status: 404 });

  const index = Number(new URL(request.url).searchParams.get("i") ?? "0");
  const keys = imageKeysOf(product);
  if (!Number.isInteger(index) || index < 0 || index >= keys.length) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  const key = keys[index]!;
  if (key.startsWith("https://") || key.startsWith("/")) return Response.json({ error: "NOT_FOUND" }, { status: 404 });

  try {
    const blob = await get(key, { access: "private" });
    if (!blob || blob.statusCode !== 200 || !IMAGE_TYPES.includes(blob.blob.contentType ?? "")) {
      return Response.json({ error: "NOT_FOUND" }, { status: 404 });
    }
    return new Response(blob.stream, {
      headers: {
        "Content-Type": blob.blob.contentType!,
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch {
    return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  }
}
