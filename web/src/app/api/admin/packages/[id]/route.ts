import { adminRoute } from "@/server/lib/admin-route";
import { QUESTION_ROLES, getPackage, savePackageItems } from "@/server/modules/questions/admin";
import { badId, bodyOf, mutationRoute } from "@/server/modules/questions/http";

type Ctx = { params: Promise<{ id: string }> };

/** Detail paket soal satu jadwal mapel (id = competition_subjects.id). */
export async function GET(_request: Request, context: Ctx) {
  const { id } = await context.params;
  return badId(id) ?? adminRoute(QUESTION_ROLES, () => getPackage(id));
}

/** API-QST-05 — ganti seluruh pemetaan nomor → soal: { items: [{ questionNumber, questionId }] }. */
export async function PUT(request: Request, context: Ctx) {
  const { id } = await context.params;
  return badId(id) ?? mutationRoute(request, QUESTION_ROLES, async (actor) => {
    await savePackageItems(actor, id, await bodyOf(request));
    return getPackage(id);
  });
}
