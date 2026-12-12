import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorResponse } from "@/server/lib/errors";

/**
 * Total pendaftar per event untuk grafik dashboard. Seluruh jenis paket (Gratis & VIP) dan
 * seluruh status pembayaran dihitung, kecuali draf yang belum diajukan. Dihitung per peserta
 * unik, sehingga satu peserta tidak tercatat dua kali pada event yang sama.
 */
export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  try {
    const [events, registrations] = await Promise.all([
      db.competition.findMany({
        select: { id: true, name: true, eventStartAt: true, createdAt: true },
        orderBy: [{ eventStartAt: "desc" }, { createdAt: "desc" }],
      }),
      db.registration.findMany({
        where: { status: { not: "DRAFT" } },
        select: { competitionId: true, userId: true },
        distinct: ["competitionId", "userId"],
      }),
    ]);
    const totals = new Map<string, number>();
    for (const r of registrations) totals.set(r.competitionId, (totals.get(r.competitionId) ?? 0) + 1);
    return Response.json({
      events: events.map((e) => ({
        id: e.id,
        name: e.name,
        eventStartAt: e.eventStartAt?.toISOString() ?? null,
        total: totals.get(e.id) ?? 0,
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
