import { getCurrentActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { validateReferralCode } from "@/server/modules/affiliate/service";
import { z } from "zod";

export async function POST(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (actor.role !== "PARTICIPANT") return Response.json({ error: { code: "FORBIDDEN", message: "Fitur ini khusus peserta." } }, { status: 403 });
  try {
    const input = z.object({ competitionId: z.string().uuid(), code: z.string().trim().min(5).max(32) }).parse(await request.json());
    const result = await validateReferralCode(actor.id, input.competitionId, input.code);
    return Response.json({ valid: true, discountAmount: result.discountAmount.toString() });
  } catch (error) {
    return errorResponse(error);
  }
}
