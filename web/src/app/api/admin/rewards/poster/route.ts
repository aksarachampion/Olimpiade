import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { searchParamsObject } from "@/server/lib/admin-route";
import { errorResponse } from "@/server/lib/errors";
import { posterResponse } from "@/server/modules/rewards/poster";
import { previewPoster } from "@/server/modules/rewards/service";

export const runtime = "nodejs";

/** Pratinjau poster (draft) khusus admin. */
export async function GET(request: Request) {
  const actor = await getCurrentActor();
  if (!actor || !STAFF_ROLES.includes(actor.role)) return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  try {
    return await posterResponse(await previewPoster(searchParamsObject(request)));
  } catch (error) {
    return errorResponse(error);
  }
}
