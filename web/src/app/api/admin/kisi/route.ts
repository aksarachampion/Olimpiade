import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { AppError } from "@/server/lib/errors";
import { kisiAdminOverview, setKisiConfig } from "@/server/modules/kisi/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const eventIdOf = (request: Request) => {
  const id = new URL(request.url).searchParams.get("competitionId") ?? "";
  if (!UUID.test(id)) throw new AppError("VALIDATION", "Pilih event terlebih dahulu.");
  return id;
};

/** Kisi-kisi per event: kuota (250–500), penerima Gratis/VIP, dan status berkas tiap mapel. */
export async function GET(request: Request) {
  return adminRoute(STAFF_ROLES, async () => kisiAdminOverview(eventIdOf(request)));
}

/** Ubah kuota & jatah: `{ kisiQuota, kisiVipCount, kisiFreeCount }`. */
export async function PATCH(request: Request) {
  return adminRoute(STAFF_ROLES, async (actor) => setKisiConfig(actor, eventIdOf(request), await request.json().catch(() => ({}))));
}
