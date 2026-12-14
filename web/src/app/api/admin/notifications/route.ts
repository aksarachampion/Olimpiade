import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { broadcastOptions, listBroadcasts, sendBroadcast } from "@/server/modules/notifications/broadcast";

/** Admin → Notifikasi: riwayat broadcast + opsi filter. Kanal email belum tersedia. */
export async function GET() {
  return adminRoute(STAFF_ROLES, async () => {
    const [broadcasts, options] = await Promise.all([listBroadcasts(), broadcastOptions()]);
    return { broadcasts, ...options, emailAvailable: false };
  });
}

/** Kirim broadcast in-app ke audiens terpilih. Body: { title, body, linkUrl?, competitionId?, registrationType?, registrationStatus?, educationLevelId?, expectedCount? }. */
export async function POST(request: Request) {
  return adminRoute(
    STAFF_ROLES,
    async (actor) => sendBroadcast(actor, await request.json().catch(() => ({}))),
    201,
  );
}
