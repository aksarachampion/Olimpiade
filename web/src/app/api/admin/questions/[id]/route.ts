import { adminRoute } from "@/server/lib/admin-route";
import { QUESTION_ROLES, getQuestion } from "@/server/modules/questions/admin";
import { badId, bodyOf, mutationRoute } from "@/server/modules/questions/http";
import { saveQuestion } from "@/server/modules/questions/service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Ctx) {
  const { id } = await context.params;
  return badId(id) ?? adminRoute(QUESTION_ROLES, () => getQuestion(id));
}

/**
 * API-QST-03 — ubah soal. Soal disetujui kembali ke Ditinjau. Soal yang dipakai paket
 * terkunci tidak diubah di tempat: service membuat versi baru dan mengarsipkan yang lama.
 */
export async function PUT(request: Request, context: Ctx) {
  const { id } = await context.params;
  return badId(id) ?? mutationRoute(request, QUESTION_ROLES, async (actor) => {
    const saved = await saveQuestion(actor, await bodyOf(request), id);
    return getQuestion(saved.id);
  });
}
