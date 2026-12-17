import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { editWinnerProfile, getParticipant, setParticipantStatus } from "@/server/modules/participants/service";

type Ctx = { params: Promise<{ id: string }> };

/** Detail peserta: profil, pendaftaran, pembayaran, sesi ujian, sertifikat, poin. */
export async function GET(_request: Request, context: Ctx) {
  return adminRoute(STAFF_ROLES, async () => getParticipant((await context.params).id));
}

/** Ubah status akun ({ status, reason }); sesi login dicabut bila bukan ACTIVE. */
export async function PATCH(request: Request, context: Ctx) {
  return adminRoute(STAFF_ROLES, async (actor) => {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const id = (await context.params).id;
    return body.action === "edit-profile"
      ? editWinnerProfile(actor, id, body)
      : setParticipantStatus(actor, id, body);
  });
}
