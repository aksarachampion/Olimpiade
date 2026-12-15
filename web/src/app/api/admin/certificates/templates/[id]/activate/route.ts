import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { setTemplateActive } from "@/server/modules/certificates/templates";
import { assertTemplateId, crossOriginResponse } from "../../http";

export const runtime = "nodejs";

const schema = z.object({ active: z.boolean() });

/** POST { active } → aktifkan (template lain event + tipe sama otomatis nonaktif) atau nonaktifkan. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const bad = crossOriginResponse(request);
  if (bad) return bad;
  return adminRoute(STAFF_ROLES, async (actor) => {
    const id = assertTemplateId((await context.params).id);
    const { active } = schema.parse(await request.json());
    return { template: await setTemplateActive(actor, id, active) };
  });
}
