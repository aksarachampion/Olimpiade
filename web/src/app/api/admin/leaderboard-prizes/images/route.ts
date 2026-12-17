import { randomUUID } from "node:crypto";
import { get, put } from "@/server/lib/blob";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { isValidPaymentProofFile } from "@/lib/payment-proof";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: "Silakan masuk." }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: "Akses khusus admin." }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !(await isValidPaymentProofFile(file))) {
    return Response.json({ error: "Gambar harus JPG, PNG, atau WebP yang valid, maksimal 4 MB." }, { status: 422 });
  }
  const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
  try {
    const blob = await put(`leaderboard-prizes/${randomUUID()}.${ext}`, file, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: file.type,
      cacheControlMaxAge: 60,
    });
    return Response.json({ key: blob.pathname }, { status: 201 });
  } catch {
    return Response.json({ error: "Gambar hadiah gagal diunggah." }, { status: 503 });
  }
}

export async function GET(request: Request) {
  const actor = await getCurrentActor();
  if (!actor || !STAFF_ROLES.includes(actor.role)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const key = new URL(request.url).searchParams.get("key") ?? "";
  if (!/^leaderboard-prizes\/[\w.-]+$/.test(key)) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  try {
    const blob = await get(key, { access: "private" });
    if (!blob || blob.statusCode !== 200) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
    return new Response(blob.stream, { headers: { "Content-Type": blob.blob.contentType ?? "application/octet-stream", "Cache-Control": "private, max-age=300" } });
  } catch {
    return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  }
}
