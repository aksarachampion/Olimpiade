import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { notFound } from "@/server/lib/errors";
import { setPembahasanKeyActive } from "@/server/modules/pembahasan/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Aktifkan/nonaktifkan kunci: `{ isActive }`. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return adminRoute(STAFF_ROLES, async (actor) => {
    const { id } = await context.params;
    if (!UUID.test(id)) throw notFound("Kunci pembahasan");
    const { isActive } = z.object({ isActive: z.boolean() }).parse(await request.json().catch(() => ({})));
    return { key: await setPembahasanKeyActive(actor, id, isActive) };
  });
}
