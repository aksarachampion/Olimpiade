import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { extendSession } from "@/server/modules/exams/service";
import { badId, bodyOf, mutationRoute } from "@/server/modules/questions/http";

const schema = z.object({ minutes: z.coerce.number().int(), reason: z.string().max(1000) });

/** Perpanjang waktu satu sesi ujian yang sedang berjalan (Super Admin / Admin), wajib alasan. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return badId(id) ?? mutationRoute(request, STAFF_ROLES, async (actor) => {
    const { minutes, reason } = schema.parse(await bodyOf(request));
    return extendSession(actor, id, minutes, reason);
  });
}
