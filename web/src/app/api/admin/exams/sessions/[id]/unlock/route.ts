import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { unlockSessionDevice } from "@/server/modules/exams/service";
import { badId, bodyOf, mutationRoute } from "@/server/modules/questions/http";

const schema = z.object({ reason: z.string().max(1000) });

/** Buka kunci perangkat sesi ujian agar peserta bisa lanjut di perangkat lain (Super Admin / Admin). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return badId(id) ?? mutationRoute(request, STAFF_ROLES, async (actor) => {
    const { reason } = schema.parse(await bodyOf(request));
    return unlockSessionDevice(actor, id, reason);
  });
}
