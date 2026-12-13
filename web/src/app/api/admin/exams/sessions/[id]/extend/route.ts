import { getCurrentActor } from "@/server/auth/session";
import { AppError, errorResponse } from "@/server/lib/errors";
import { extendSession } from "@/server/modules/exams/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Perpanjang waktu satu sesi ujian yang sedang berjalan. Hanya Super Admin. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (actor.role !== "SUPER_ADMIN") return Response.json({ error: { code: "FORBIDDEN", message: "Perpanjangan waktu hanya untuk Super Admin." } }, { status: 403 });
  try {
    const { id } = await context.params;
    if (!UUID.test(id)) throw new AppError("VALIDATION", "Identitas sesi tidak valid.");
    const body = (await request.json().catch(() => null)) as { minutes?: unknown; reason?: unknown } | null;
    const minutes = Number(body?.minutes);
    const reason = typeof body?.reason === "string" ? body.reason : "";
    const row = await extendSession(actor, id, minutes, reason);
    return Response.json({ ok: true, deadlineAt: row.deadlineAt.toISOString() });
  } catch (err) {
    return errorResponse(err);
  }
}
