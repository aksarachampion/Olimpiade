import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { getAdminExamOverview } from "@/server/modules/exams/admin-overview";

/** Ringkasan jendela ujian + roster sesi untuk monitor admin (polling). */
export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  try {
    const data = await getAdminExamOverview(new Date());
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
