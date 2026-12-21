import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorResponse } from "@/server/lib/errors";
import { isEventSubject } from "@/lib/subject-catalog";

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });

  try {
    const rows = await db.subject.findMany({
      where: { isActive: true, educationLevel: { isActive: true } },
      select: { id: true, code: true, name: true, description: true, educationLevel: { select: { code: true, name: true } } },
      orderBy: [{ educationLevel: { sortOrder: "asc" } }, { sortOrder: "asc" }, { code: "asc" }, { name: "asc" }],
    });
    // Daftar resmi per jenjang + mapel tambahan admin (kode "MP-"); satu nama per jenjang (kode "AC-" diutamakan karena diurutkan lebih dulu).
    const seen = new Set<string>();
    const subjects = rows.filter((row) => {
      if (!isEventSubject(row.educationLevel.code, row.name, row.code)) return false;
      const key = `${row.educationLevel.code}|${row.name}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return Response.json({ subjects });
  } catch (error) {
    return errorResponse(error);
  }
}
