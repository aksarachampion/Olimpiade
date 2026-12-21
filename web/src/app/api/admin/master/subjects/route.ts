import { STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { adminRoute } from "@/server/lib/admin-route";
import { createSubjectForLevels, saveSubject } from "@/server/modules/master/service";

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

/**
 * Tambah mapel. `{ name, description?, levelIds[] }` membuat mapel untuk beberapa jenjang sekaligus
 * (kode otomatis "MP-…"); bentuk lama `{ educationLevelId, code, name, … }` tetap didukung.
 */
export async function POST(request: Request) {
  return adminRoute(STAFF_ROLES, async (actor) => {
    const body = await request.json().catch(() => ({}));
    if (body && typeof body === "object" && "levelIds" in body) {
      const subjects = await createSubjectForLevels(actor, body);
      return { subject: subjects[0], subjects };
    }
    return { subject: await saveSubject(actor, body) };
  }, 201);
}
