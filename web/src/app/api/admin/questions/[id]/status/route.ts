import { z } from "zod";
import { QUESTION_ROLES, getQuestion } from "@/server/modules/questions/admin";
import { badId, bodyOf, mutationRoute } from "@/server/modules/questions/http";
import { changeQuestionStatus } from "@/server/modules/questions/service";

const schema = z.object({ status: z.enum(["DRAFT", "REVIEW", "APPROVED", "ARCHIVED"]) });

/** Ubah status satu soal sesuai alur: Draf → Ditinjau → Disetujui; Arsip ↔ Draf. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return badId(id) ?? mutationRoute(request, QUESTION_ROLES, async (actor) => {
    const { status } = schema.parse(await bodyOf(request));
    await changeQuestionStatus(actor, id, status);
    return getQuestion(id);
  });
}
