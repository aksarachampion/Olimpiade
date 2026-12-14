import { STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { adminRoute } from "@/server/lib/admin-route";
import { saveLevel } from "@/server/modules/master/service";

/** UI-ADM-04 — semua jenjang + jumlah mapel, profil peserta, dan pendaftaran yang memakainya. */
export async function GET() {
  return adminRoute(STAFF_ROLES, async () => ({
    levels: await db.educationLevel.findMany({
      orderBy: { sortOrder: "asc" },
      include: { _count: { select: { subjects: true, profiles: true, registrations: true } } },
    }),
  }));
}

export async function POST(request: Request) {
  return adminRoute(STAFF_ROLES, async (actor) => ({ level: await saveLevel(actor, await request.json().catch(() => ({}))) }), 201);
}
