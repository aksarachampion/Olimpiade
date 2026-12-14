import { z } from "zod";
import { PACKAGE_LOCK_ROLES, lockPackageChecked } from "@/server/modules/questions/admin";
import { badId, bodyOf, mutationRoute } from "@/server/modules/questions/http";

const schema = z.object({ reason: z.string().trim().min(5, "Alasan penguncian minimal 5 karakter.").max(1000) });

/** API-QST-07 — kunci paket (Super Admin / Panitia). Setelah terkunci paket hanya-baca. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return badId(id) ?? mutationRoute(request, PACKAGE_LOCK_ROLES, async (actor) => {
    const { reason } = schema.parse(await bodyOf(request));
    return lockPackageChecked(actor, id, reason);
  });
}
