import { STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { adminRoute } from "@/server/lib/admin-route";
import { saveSubject } from "@/server/modules/master/service";

/** UI-ADM-05 — semua mapel (aktif & nonaktif) + jumlah pemakaian di event dan bank soal. */
export async function GET() {
  return adminRoute(STAFF_ROLES, async () => {
    const [subjects, levels] = await Promise.all([
      db.subject.findMany({
        orderBy: [{ educationLevel: { sortOrder: "asc" } }, { sortOrder: "asc" }, { name: "asc" }],
        include: {
          educationLevel: { select: { id: true, code: true, name: true } },
          _count: { select: { competitionSubjects: true, questions: true } },
        },
      }),
      db.educationLevel.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, code: true, name: true, isActive: true } }),
    ]);
    return { subjects, levels };
  });
}

export async function POST(request: Request) {
  return adminRoute(STAFF_ROLES, async (actor) => ({ subject: await saveSubject(actor, await request.json().catch(() => ({}))) }), 201);
}
