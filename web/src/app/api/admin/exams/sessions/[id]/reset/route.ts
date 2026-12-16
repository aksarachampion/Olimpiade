import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { resetSession } from "@/server/modules/exams/service";
import { badId, bodyOf, mutationRoute } from "@/server/modules/questions/http";

const schema = z.object({ reason: z.string().max(1000) });

/** Reset penuh sesi ujian (jawaban dihapus, waktu dimulai ulang). Aturan kelayakan di session-policy.ts. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return badId(id) ?? mutationRoute(request, STAFF_ROLES, async (actor) => {
    const { reason } = schema.parse(await bodyOf(request));
    return resetSession(actor, id, reason);
  });
}
