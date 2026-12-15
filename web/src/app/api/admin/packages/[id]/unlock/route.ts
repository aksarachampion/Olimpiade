import { z } from "zod";
import { PACKAGE_UNLOCK_ROLES, unlockPackageChecked } from "@/server/modules/questions/admin";
import { badId, bodyOf, mutationRoute } from "@/server/modules/questions/http";

const schema = z.object({ reason: z.string().trim().min(5, "Alasan buka kunci minimal 5 karakter.").max(1000) });

/** Buka kunci paket (khusus Super Admin). Ditolak bila ujian mapel ini sudah dimulai peserta. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return badId(id) ?? mutationRoute(request, PACKAGE_UNLOCK_ROLES, async (actor) => {
    const { reason } = schema.parse(await bodyOf(request));
    return unlockPackageChecked(actor, id, reason);
  });
}
