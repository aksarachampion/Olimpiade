import { requireActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { getSessionStatus } from "@/server/modules/exams/service";

/** Polling status ujian (waktu & deadline dari server). */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireActor("PARTICIPANT");
    const { id } = await context.params;
    const clientId = new URL(request.url).searchParams.get("clientId") ?? "";
    return Response.json(await getSessionStatus(actor, id, clientId), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
