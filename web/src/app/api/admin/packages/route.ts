import { adminRoute } from "@/server/lib/admin-route";
import { QUESTION_ROLES, listPackages } from "@/server/modules/questions/admin";

/** Event → jadwal mapel + status paket soal (UI-ADM-10). */
export async function GET() {
  return adminRoute(QUESTION_ROLES, () => listPackages());
}
