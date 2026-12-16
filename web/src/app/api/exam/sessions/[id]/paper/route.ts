import type { NextRequest } from "next/server";
import { requireActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { getExamPaper } from "@/server/modules/exams/service";

/** API-EXAM-04 Lembar soal + jawaban tersimpan (untuk lanjut setelah koneksi putus). */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/exam/sessions/[id]/paper">) {
  try {
    const actor = await requireActor("PARTICIPANT");
    const { id } = await ctx.params;
    const clientId = request.nextUrl.searchParams.get("clientId") ?? "";
    return Response.json(await getExamPaper(actor, id, clientId), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
