import type { NextRequest } from "next/server";
import { requireActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { markShown } from "@/server/modules/exams/service";

/** Catat soal yang sudah ditampilkan (event IRT). */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/exam/sessions/[id]/shown">) {
  try {
    const actor = await requireActor("PARTICIPANT");
    const { id } = await ctx.params;
    return Response.json(await markShown(actor, id, await request.json()));
  } catch (err) {
    return errorResponse(err);
  }
}
