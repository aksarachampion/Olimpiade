import { z } from "zod";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { listExpiredCases } from "@/server/modules/payments/expiry-cases";

export async function GET(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  try {
    const status = z.enum(["AWAITING_REVIEW", "REJECTED", "APPROVED"]).default("AWAITING_REVIEW").parse(new URL(request.url).searchParams.get("status") ?? undefined);
    return Response.json({ cases: await listExpiredCases(status) });
  } catch (error) {
    return errorResponse(error);
  }
}
