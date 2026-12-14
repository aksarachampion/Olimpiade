import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { getParticipant, setParticipantStatus } from "@/server/modules/participants/service";

type Ctx = { params: Promise<{ id: string }> };

/** Detail peserta: profil, pendaftaran, pembayaran, sesi ujian, sertifikat, poin. */
export async function GET(_request: Request, context: Ctx) {
  return adminRoute(STAFF_ROLES, async () => getParticipant((await context.params).id));
}

/** Ubah status akun ({ status, reason }); sesi login dicabut bila bukan ACTIVE. */
export async function PATCH(request: Request, context: Ctx) {
  return adminRoute(STAFF_ROLES, async (actor) =>
    setParticipantStatus(actor, (await context.params).id, await request.json().catch(() => ({}))),
  );
}
