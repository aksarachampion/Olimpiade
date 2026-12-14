import { get } from "@/server/lib/blob";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });

  const { id } = await context.params;
  const submission = await db.registrationRequirementSubmission.findUnique({
    where: { id },
    select: {
      fileKey: true,
      fileKeys: true,
      registration: { select: { userId: true } },
    },
  });
  if (!submission) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  const isOwner = actor.role === "PARTICIPANT" && actor.id === submission.registration.userId;
  const isStaff = STAFF_ROLES.includes(actor.role);
  if (!isOwner && !isStaff) return Response.json({ error: "FORBIDDEN" }, { status: 403 });

  const files = submission.fileKeys.length ? submission.fileKeys : submission.fileKey ? [submission.fileKey] : [];
  const index = Number(new URL(request.url).searchParams.get("index") ?? "0");
  if (!Number.isInteger(index) || index < 0 || index >= files.length) {
    return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  const pathname = files[index];
  if (!pathname.startsWith(`registration-evidence/${submission.registration.userId}/`)) {
    return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const blob = await get(pathname, {
    access: "private",
    ifNoneMatch: request.headers.get("if-none-match") ?? undefined,
  });
  if (!blob) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  if (blob.statusCode === 304) {
    return new Response(null, {
      status: 304,
      headers: { ETag: blob.blob.etag, "Cache-Control": "private, no-store" },
    });
  }
  return new Response(blob.stream, {
    headers: {
      "Content-Type": blob.blob.contentType,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
      "Cache-Control": "private, no-store",
      ETag: blob.blob.etag,
    },
  });
}
