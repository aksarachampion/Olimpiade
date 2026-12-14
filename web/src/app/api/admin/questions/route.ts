import { adminRoute, searchParamsObject } from "@/server/lib/admin-route";
import { QUESTION_ROLES, getQuestion, listBank } from "@/server/modules/questions/admin";
import { bodyOf, mutationRoute } from "@/server/modules/questions/http";
import { saveQuestion } from "@/server/modules/questions/service";

/** API-QST-01 — daftar soal (filter levelId, subjectId, archived=1). */
export async function GET(request: Request) {
  return adminRoute(QUESTION_ROLES, () => listBank(searchParamsObject(request)));
}

/** API-QST-02 — buat soal (status awal DRAFT). */
export async function POST(request: Request) {
  return mutationRoute(request, QUESTION_ROLES, async (actor) => {
    const created = await saveQuestion(actor, await bodyOf(request));
    return getQuestion(created.id);
  }, 201);
}
