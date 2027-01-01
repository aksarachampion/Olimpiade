import { getCurrentActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { applyForAffiliate, getParticipantPrograms, requestAffiliateCode, requestPayout } from "@/server/modules/affiliate/service";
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
      z.object({ action: z.literal("apply"), competitionId: z.string().uuid(), codeMode: z.enum(["AUTO", "CUSTOM"]), requestedCode: z.string().trim().min(5).max(32).optional() }),
      z.object({ action: z.literal("requestCode"), affiliateId: z.string().uuid(), codeMode: z.enum(["AUTO", "CUSTOM"]), requestedCode: z.string().trim().min(5).max(32).optional() }),
      z.object({ action: z.literal("payout"), affiliateId: z.string().uuid() }),
    ]).parse(await request.json());
    if (input.action === "apply") return Response.json({ application: await applyForAffiliate(actor, input.competitionId, input) }, { status: 201 });
    if (input.action === "requestCode") return Response.json({ application: await requestAffiliateCode(actor, input.affiliateId, input) }, { status: 201 });
    return Response.json({ payout: await requestPayout(actor, input.affiliateId) }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
