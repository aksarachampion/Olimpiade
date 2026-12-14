import { z } from "zod";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { jsonSafe } from "@/server/lib/json-safe";
import { changeCompetitionStatus } from "@/server/modules/competitions/service";

const schema = z.object({ status: z.enum(["PUBLISHED", "REGISTRATION_CLOSED", "ONGOING", "COMPLETED", "ARCHIVED", "DRAFT"]), reason: z.string().trim().max(500).optional() });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  try {
    const { id } = await context.params;
    const input = schema.parse(await request.json());
    return Response.json(jsonSafe({ competition: await changeCompetitionStatus(actor, id, input.status, input.reason) }));
  } catch (error) { return errorResponse(error); }
}
