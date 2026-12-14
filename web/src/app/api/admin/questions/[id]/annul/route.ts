import { z } from "zod";
import { getQuestion } from "@/server/modules/questions/admin";
import { badId, bodyOf, mutationRoute } from "@/server/modules/questions/http";
import { annulQuestion } from "@/server/modules/questions/service";

const schema = z.object({ reason: z.string().trim().min(10, "Alasan anulir minimal 10 karakter.").max(1000) });

/** Anulir soal (F-051, DEC-23) — khusus Super Admin. Rescore dilakukan di modul penilaian. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return badId(id) ?? mutationRoute(request, ["SUPER_ADMIN"], async (actor) => {
    const { reason } = schema.parse(await bodyOf(request));
    await annulQuestion(actor, id, reason);
    return getQuestion(id);
  });
}
