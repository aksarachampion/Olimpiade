import type { NextRequest } from "next/server";
import { requireActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { assertParticipantMediaAccess, streamQuestionMedia } from "@/server/modules/questions/media";

export const runtime = "nodejs";

/** Gambar soal untuk peserta: hanya soal di paket sesi ujiannya sendiri yang sedang berjalan. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/exam/sessions/[id]/media">) {
  try {
    const actor = await requireActor("PARTICIPANT");
    const { id } = await ctx.params;
    const key = request.nextUrl.searchParams.get("key") ?? "";
    await assertParticipantMediaAccess(actor, id, key);
    return await streamQuestionMedia(request, key);
  } catch (err) {
    return errorResponse(err);
  }
}
