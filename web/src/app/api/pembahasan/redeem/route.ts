import { requireActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { redeemPembahasanKey } from "@/server/modules/pembahasan/service";

/** Peserta Gratis membuka pembahasan satu mapel dengan kunci: `{ competitionSubjectId, code }`. */
export async function POST(request: Request) {
  try {
    const actor = await requireActor("PARTICIPANT");
    return Response.json(await redeemPembahasanKey(actor, await request.json().catch(() => ({}))));
  } catch (err) {
    return errorResponse(err);
  }
}
