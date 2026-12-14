import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { notFound } from "@/server/lib/errors";
import { revokeCertificate } from "@/server/modules/certificates/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const schema = z.object({ reason: z.string().trim().min(10, "Alasan minimal 10 karakter.").max(500) });

/** Cabut sertifikat (wajib alasan, tercatat di audit log). Pengganti diterbitkan lewat aksi "issue". */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  return adminRoute(STAFF_ROLES, async (actor) => {
    const { id } = await context.params;
    if (!UUID.test(id)) throw notFound("Sertifikat");
    const { reason } = schema.parse(await request.json().catch(() => ({})));
    const row = await revokeCertificate(actor, id, reason);
    return { certificate: { id: row.id, status: row.status, revokedAt: row.revokedAt } };
  });
}
