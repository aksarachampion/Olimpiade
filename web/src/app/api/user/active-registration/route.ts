import { getCurrentActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorResponse } from "@/server/lib/errors";

/**
 * Pendaftaran AKTIF peserta untuk ditampilkan di shell (bar atas).
 * Mengutamakan event yang belum selesai; null bila belum ada pendaftaran aktif.
 */
export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (actor.role !== "PARTICIPANT") return Response.json({ registration: null });
  try {
    const rows = await db.registration.findMany({
      where: { userId: actor.id, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      select: { id: true, registrationType: true, competition: { select: { name: true, eventEndAt: true } } },
      take: 10,
    });
    const now = new Date();
    const current = rows.find((r) => !r.competition.eventEndAt || r.competition.eventEndAt > now) ?? null;
    return Response.json(
      {
        registration: current
          ? { id: current.id, registrationType: current.registrationType, competitionName: current.competition.name }
          : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
