import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute, searchParamsObject } from "@/server/lib/admin-route";
import { rescoreCompetitionSubject, scoreCompetitionSubject } from "@/server/modules/scoring/service";
import { getScoringOverview, getScoringSessions } from "@/server/modules/scoring/admin-view";

/** Penilaian boleh DILIHAT oleh Examiner (menu tidak staffOnly); aksi hanya staf. */
const VIEW_ROLES = [...STAFF_ROLES, "EXAMINER" as const];

const querySchema = z.object({ competitionId: z.string().uuid().optional(), competitionSubjectId: z.string().uuid().optional() });

/**
 * GET ?competitionId=…            → ringkasan penilaian per jadwal mapel.
 * GET ?competitionSubjectId=…     → rincian sesi & nilai satu jadwal mapel.
 */
export async function GET(request: Request) {
  return adminRoute(VIEW_ROLES, async () => {
    const q = querySchema.parse(searchParamsObject(request));
    if (q.competitionSubjectId) return getScoringSessions(q.competitionSubjectId);
    return getScoringOverview(q.competitionId);
  });
}

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("score"), competitionSubjectId: z.string().uuid() }),
  z.object({ action: z.literal("rescore"), competitionSubjectId: z.string().uuid(), reason: z.string().trim().min(10, "Alasan minimal 10 karakter.").max(500) }),
]);

/** Nilai sesi yang tertunda, atau nilai ulang seluruh mapel (wajib alasan, tercatat di audit log). */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  return adminRoute(STAFF_ROLES, async (actor) => {
    const body = bodySchema.parse(await request.json().catch(() => null));
    if (body.action === "score") return { scored: await scoreCompetitionSubject(body.competitionSubjectId) };
    return rescoreCompetitionSubject(actor, body.competitionSubjectId, body.reason);
  });
}
