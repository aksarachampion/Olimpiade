import type { NextRequest } from "next/server";
import { requireActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { saveExamFeedback } from "@/server/modules/feedback/service";

/** Simpan masukan opsional peserta setelah ujian dikumpulkan. */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireActor("PARTICIPANT");
    const { id } = await ctx.params;
    return Response.json({ feedback: await saveExamFeedback(actor, id, await request.json().catch(() => ({}))) });
  } catch (err) {
    return errorResponse(err);
  }
}
