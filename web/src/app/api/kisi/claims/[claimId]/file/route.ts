import { get } from "@/server/lib/blob";
import { getCurrentActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { getKisiDownload } from "@/server/modules/kisi/service";

export async function GET(request: Request, context: { params: Promise<{ claimId: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (actor.role !== "PARTICIPANT") return Response.json({ error: { code: "FORBIDDEN", message: "Khusus akun peserta." } }, { status: 403 });
  try {
    const { claimId } = await context.params;
    const file = await getKisiDownload(actor, claimId);
    const blob = await get(file.fileKey, { access: "private", ifNoneMatch: request.headers.get("if-none-match") ?? undefined });
    if (!blob) return Response.json({ error: { code: "NOT_FOUND", message: "Berkas kisi-kisi tidak ditemukan." } }, { status: 404 });
    if (blob.statusCode === 304) return new Response(null, { status: 304, headers: { ETag: blob.blob.etag, "Cache-Control": "private, no-store" } });
    return new Response(blob.stream, { headers: { "Content-Type": blob.blob.contentType ?? "application/pdf", "Content-Disposition": `attachment; filename="kisi-kisi-${file.subject.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", ETag: blob.blob.etag } });
  } catch (error) { return errorResponse(error); }
}
