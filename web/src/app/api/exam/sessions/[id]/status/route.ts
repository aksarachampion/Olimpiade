import { getCurrentActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { getSessionStatus } from "@/server/modules/exams/service";

/** Polling status ujian (waktu & deadline dari server). */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  try {
    const { id } = await context.params;
    return Response.json(await getSessionStatus(actor, id), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
