import { QUESTION_ROLES, validatePackageAndMark } from "@/server/modules/questions/admin";
import { badId, mutationRoute } from "@/server/modules/questions/http";

/** API-QST-06 — validasi paket; valid → status VALIDATED (siap dikunci). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return badId(id) ?? mutationRoute(request, QUESTION_ROLES, () => validatePackageAndMark(id));
}
