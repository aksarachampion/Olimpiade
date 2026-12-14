import { STAFF_ROLES, getCurrentActor } from "@/server/auth/session";
import { searchParamsObject } from "@/server/lib/admin-route";
import { csvResponse } from "@/server/lib/csv";
import { errorResponse } from "@/server/lib/errors";
import { buildExport } from "@/server/modules/reports/service";

type Ctx = { params: Promise<{ kind: string }> };

/** Unduh CSV: /api/admin/reports/export/{peserta|pendaftaran|pembayaran|hasil}?competitionId= */
export async function GET(request: Request, context: Ctx) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Anda tidak memiliki akses untuk tindakan ini." } }, { status: 403 });
  try {
    const { kind } = await context.params;
    const out = await buildExport(actor, kind, searchParamsObject(request));
    return csvResponse(out.filename, out.headers, out.rows);
  } catch (error) {
    return errorResponse(error);
  }
}
