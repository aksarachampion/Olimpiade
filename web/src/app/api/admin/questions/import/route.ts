import { QUESTION_ROLES, importQuestions } from "@/server/modules/questions/admin";
import { bodyOf, mutationRoute } from "@/server/modules/questions/http";

export const maxDuration = 300;

/**
 * API-QST-04 — impor soal massal. Berkas CSV di-parse di browser; body:
 * { subjectId, status, dryRun, rows: [{ line, difficulty, content, explanation?, options[] }] }.
 */
export async function POST(request: Request) {
  return mutationRoute(request, QUESTION_ROLES, async (actor) => importQuestions(actor, await bodyOf(request)));
}
