import { QUESTION_ROLES, bulkChangeStatus } from "@/server/modules/questions/admin";
import { bodyOf, mutationRoute } from "@/server/modules/questions/http";

/** Ubah status banyak soal sekaligus: { ids: string[], status }. */
export async function POST(request: Request) {
  return mutationRoute(request, QUESTION_ROLES, async (actor) => bulkChangeStatus(actor, await bodyOf(request)));
}
