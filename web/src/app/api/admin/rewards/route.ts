import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { confirmWinner, editWinner, getRewardAdmin, publishWinner, revertWinner, saveReward } from "@/server/modules/rewards/service";

const id = z.string().uuid();

/** Pengaturan, kandidat, pemenang, dan riwayat Big/Main Reward. */
export async function GET() {
  return adminRoute(STAFF_ROLES, () => getRewardAdmin());
}

/** Buat/ubah pengaturan hadiah. Nonaktifkan & hapus memakai /api/admin/leaderboards (tabel yang sama). */
export async function POST(request: Request) {
  return adminRoute(STAFF_ROLES, async (actor) => {
    const body = await request.json();
    return saveReward(actor, body, id.optional().parse(body?.id));
  });
}

const actionSchema = z.discriminatedUnion("action", [
  z.looseObject({ action: z.literal("confirm") }),
  z.looseObject({ action: z.literal("edit"), id }),
  z.object({ action: z.literal("publish"), id }),
  z.object({ action: z.literal("revert"), id, reason: z.string().trim().min(5, "Tulis alasan singkat").max(500) }),
]);

export async function PATCH(request: Request) {
  return adminRoute(STAFF_ROLES, async (actor) => {
    const body = actionSchema.parse(await request.json());
    if (body.action === "confirm") return confirmWinner(actor, body);
    if (body.action === "edit") return editWinner(actor, body.id, body);
    if (body.action === "publish") return publishWinner(actor, body.id);
    return revertWinner(actor, body.id, body.reason);
  });
}
