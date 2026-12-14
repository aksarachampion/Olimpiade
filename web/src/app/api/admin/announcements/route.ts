import { STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { adminRoute } from "@/server/lib/admin-route";
import { publishAnnouncement, saveAnnouncement } from "@/server/modules/announcements/service";

/** UI-ADM-17 — daftar pengumuman (belum dihapus) + opsi event & jenjang untuk form. */
export async function GET() {
  return adminRoute(STAFF_ROLES, async () => {
    const [announcements, competitions, levels] = await Promise.all([
      db.announcement.findMany({
        where: { deletedAt: null },
        orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
        include: {
          competition: { select: { id: true, name: true } },
          educationLevel: { select: { id: true, name: true } },
          createdBy: { select: { name: true } },
        },
      }),
      db.competition.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, name: true } }),
      db.educationLevel.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    ]);
    return { announcements, competitions, levels };
  });
}

/** Buat pengumuman (draf). Body `{ ..., publish: true }` langsung menerbitkannya. */
export async function POST(request: Request) {
  return adminRoute(
    STAFF_ROLES,
    async (actor) => {
      const body = await request.json().catch(() => ({}));
      const row = await saveAnnouncement(actor, body);
      return { announcement: body?.publish === true ? await publishAnnouncement(actor, row.id) : row };
    },
    201,
  );
}
