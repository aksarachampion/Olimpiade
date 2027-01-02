import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute, searchParamsObject } from "@/server/lib/admin-route";
import { calibrateCompetitionSubject, listCalibrationRuns } from "@/server/modules/irt/service";
import { listTryoutPackages, saveTryoutPackage } from "@/server/modules/tryout/packages";
import { computeTryoutRanking, publishTryoutRanking, tryoutAdminOverview } from "@/server/modules/tryout/ranking";
import { db } from "@/server/db";

/** Admin IRT & Try Out: paket soal, kalibrasi, dan peringkat gabungan. */
export async function GET(request: Request) {
  return adminRoute(STAFF_ROLES, async () => {
    const q = z.object({ competitionSubjectId: z.string().uuid().optional() }).parse(searchParamsObject(request));
    if (q.competitionSubjectId) return { runs: await listCalibrationRuns(q.competitionSubjectId) };
    const [packages, tryouts, regular] = await Promise.all([
      listTryoutPackages(),
      tryoutAdminOverview(),
      db.competitionSubject.findMany({
        where: { competition: { eventType: "REGULER", scoringMethod: "IRT_2PL" } },
        orderBy: { windowStartAt: "desc" },
        select: {
          id: true,
          subject: { select: { name: true, educationLevel: { select: { name: true } } } },
          competition: { select: { name: true } },
          irtRuns: { orderBy: { version: "desc" }, take: 1 },
          _count: { select: { examSessions: true } },
        },
      }),
    ]);
    return {
      ...packages,
      tryouts,
      regular: regular.map((cs) => ({
        id: cs.id,
        name: `${cs.competition.name} · ${cs.subject.name} (${cs.subject.educationLevel.name})`,
        sessions: cs._count.examSessions,
        run: cs.irtRuns[0] ?? null,
      })),
    };
  });
}

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("savePackage"), package: z.unknown() }),
  z.object({ action: z.literal("calibrate"), competitionSubjectId: z.string().uuid() }),
  z.object({ action: z.literal("rankTryout"), competitionId: z.string().uuid() }),
  z.object({ action: z.literal("publishTryout"), runId: z.string().uuid() }),
]);

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  return adminRoute(STAFF_ROLES, async (actor) => {
    const body = bodySchema.parse(await request.json().catch(() => null));
    if (body.action === "savePackage") return saveTryoutPackage(actor, body.package);
    if (body.action === "calibrate") return calibrateCompetitionSubject(actor, body.competitionSubjectId);
    if (body.action === "rankTryout") return computeTryoutRanking(actor, body.competitionId);
    return publishTryoutRanking(actor, body.runId);
  });
}
