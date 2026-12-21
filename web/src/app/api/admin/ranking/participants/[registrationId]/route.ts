import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { notFound } from "@/server/lib/errors";
import { updateDisplayIdentity } from "@/server/modules/ranking/display";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ubah nama & asal sekolah yang ditampilkan di ranking/leaderboard: `{ fullName, schoolName, reason? }`. */
export async function POST(request: Request, context: { params: Promise<{ registrationId: string }> }) {
  return adminRoute(STAFF_ROLES, async (actor) => {
    const { registrationId } = await context.params;
    if (!UUID.test(registrationId)) throw notFound("Pendaftaran");
    return { registration: await updateDisplayIdentity(actor, registrationId, await request.json().catch(() => ({}))) };
  });
}
