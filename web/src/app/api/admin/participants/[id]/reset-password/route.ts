import { adminRoute } from "@/server/lib/admin-route";
import { notFound } from "@/server/lib/errors";
import { resetParticipantPassword } from "@/server/modules/participants/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reset password peserta (`{ reason }`), khusus SUPER_ADMIN & ADMIN. Membalas
 * `{ temporaryPassword, revokedSessions }`; password sementara hanya dikirim SEKALI ini
 * dan tidak disimpan dalam bentuk polos maupun di audit log.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  const response = await adminRoute(["SUPER_ADMIN", "ADMIN"], async (actor) => {
    const { id } = await context.params;
    if (!UUID.test(id)) throw notFound("Peserta");
    return resetParticipantPassword(actor, id, await request.json().catch(() => ({})));
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
