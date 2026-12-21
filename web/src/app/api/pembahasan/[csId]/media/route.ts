import type { NextRequest } from "next/server";
import { requireActor } from "@/server/auth/session";
import { errorResponse, notFound } from "@/server/lib/errors";
import { isQuestionMediaKey } from "@/lib/question-media";
import { streamQuestionMedia } from "@/server/modules/questions/media";
import { assertPembahasanMediaAccess } from "@/server/modules/pembahasan/service";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Gambar soal di halaman pembahasan (hanya untuk peserta yang punya akses pembahasan mapel itu). */
export async function GET(request: NextRequest, ctx: { params: Promise<{ csId: string }> }) {
  try {
    const actor = await requireActor("PARTICIPANT");
    const { csId } = await ctx.params;
    const key = request.nextUrl.searchParams.get("key") ?? "";
    if (!UUID.test(csId) || !isQuestionMediaKey(key)) throw notFound("Gambar");
    await assertPembahasanMediaAccess(actor.id, csId, key);
    return await streamQuestionMedia(request, key);
  } catch (err) {
    return errorResponse(err);
  }
}
