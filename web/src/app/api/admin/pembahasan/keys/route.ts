import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { AppError } from "@/server/lib/errors";
import { createPembahasanKeys, listPembahasanKeys } from "@/server/modules/pembahasan/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Daftar kunci pembahasan + status pembahasan per mapel: `?competitionId=…`. */
export async function GET(request: Request) {
  return adminRoute(STAFF_ROLES, async () => {
    const id = new URL(request.url).searchParams.get("competitionId") ?? "";
    if (!UUID.test(id)) throw new AppError("VALIDATION", "Pilih event terlebih dahulu.");
    return listPembahasanKeys(id);
  });
}

/** Buat kunci: `{ competitionId, competitionSubjectId?, count, maxUses, label?, expiresAt? }`. */
export async function POST(request: Request) {
  return adminRoute(STAFF_ROLES, async (actor) => ({ keys: await createPembahasanKeys(actor, await request.json().catch(() => ({}))) }), 201);
}
