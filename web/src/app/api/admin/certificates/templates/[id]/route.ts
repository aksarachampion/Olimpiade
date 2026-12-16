import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { deleteTemplate, updateTemplate } from "@/server/modules/certificates/templates";
import { assertTemplateId, crossOriginResponse } from "../http";

export const runtime = "nodejs";

/** PATCH { name?, layout? } → ubah nama dan/atau tata letak template. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const bad = crossOriginResponse(request);
  if (bad) return bad;
  return adminRoute(STAFF_ROLES, async (actor) => {
    const id = assertTemplateId((await context.params).id);
    return { template: await updateTemplate(actor, id, await request.json()) };
  });
}

/** DELETE → hapus template yang belum pernah dipakai sertifikat (yang sudah dipakai: nonaktifkan). */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const bad = crossOriginResponse(request);
  if (bad) return bad;
  return adminRoute(STAFF_ROLES, async (actor) => {
    const id = assertTemplateId((await context.params).id);
    return { template: await deleteTemplate(actor, id) };
  });
}
