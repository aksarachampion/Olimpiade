import { applyDefaultScoring } from "@/server/modules/questions/admin";
import { badId, mutationRoute } from "@/server/modules/questions/http";

/** Pasang aturan skor standar (1–9 Mudah 2 · 10–17 Sedang 3 · 18–24 Sulit 4 · 25–30 Sangat Sulit 5 = 100 poin). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return badId(id) ?? mutationRoute(request, ["SUPER_ADMIN", "ADMIN"], (actor) => applyDefaultScoring(actor, id));
}
