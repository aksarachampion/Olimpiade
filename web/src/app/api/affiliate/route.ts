import { getCurrentActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { jsonSafe } from "@/server/lib/json-safe";
import { applyForAffiliate, getParticipantPrograms, requestPayout } from "@/server/modules/affiliate/service";
import { z } from "zod";

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (actor.role !== "PARTICIPANT") return Response.json({ error: { code: "FORBIDDEN", message: "Fitur ini khusus peserta." } }, { status: 403 });
  try {
    return Response.json({ programs: await getParticipantPrograms(actor.id) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (actor.role !== "PARTICIPANT") return Response.json({ error: { code: "FORBIDDEN", message: "Fitur ini khusus peserta." } }, { status: 403 });
  try {
    const input = z.discriminatedUnion("action", [
      z.object({ action: z.literal("apply"), competitionId: z.string().uuid() }),
      z.object({ action: z.literal("payout"), affiliateId: z.string().uuid() }),
    ]).parse(await request.json());
    if (input.action === "apply") return Response.json({ application: await applyForAffiliate(actor, input.competitionId) }, { status: 201 });
    return Response.json(jsonSafe({ payout: await requestPayout(actor, input.affiliateId) }), { status: 201 });
  } catch (error) { return errorResponse(error); }
}
