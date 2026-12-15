import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute, searchParamsObject } from "@/server/lib/admin-route";
import { createTemplate, listTemplates } from "@/server/modules/certificates/templates";
import { crossOriginResponse, readBackgroundFile } from "./http";

export const runtime = "nodejs";

const querySchema = z.object({ competitionId: z.string().uuid("Pilih event.") });

/** GET ?competitionId=… → template sertifikat event (semua tipe, termasuk nonaktif). */
export async function GET(request: Request) {
  return adminRoute(STAFF_ROLES, async () => {
    const q = querySchema.parse(searchParamsObject(request));
    return { templates: await listTemplates(q.competitionId) };
  });
}

/** POST multipart { competitionId, type, name, file } → template baru (nonaktif, tata letak bawaan). */
export async function POST(request: Request) {
  const bad = crossOriginResponse(request);
  if (bad) return bad;
  return adminRoute(
    STAFF_ROLES,
    async (actor) => {
      const form = await request.formData().catch(() => null);
      const bytes = await readBackgroundFile(form);
      const template = await createTemplate(actor, { competitionId: form?.get("competitionId"), type: form?.get("type"), name: form?.get("name") }, bytes);
      return { template };
    },
    201,
  );
}
