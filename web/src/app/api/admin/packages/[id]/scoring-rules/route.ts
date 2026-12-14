import { applyDefaultScoring } from "@/server/modules/questions/admin";
import { badId, mutationRoute } from "@/server/modules/questions/http";

/** Pasang aturan skor standar (1–8 Mudah 2 · 9–16 Sedang 3 · 17–24 Sulit 4 · 25–30 Sangat sulit 5) untuk event paket ini. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return badId(id) ?? mutationRoute(request, ["SUPER_ADMIN", "ADMIN"], (actor) => applyDefaultScoring(actor, id));
}
