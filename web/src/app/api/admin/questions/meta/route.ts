import { adminRoute } from "@/server/lib/admin-route";
import { QUESTION_ROLES, getBankMeta } from "@/server/modules/questions/admin";

/** Jenjang → mapel + hitungan soal per status dan soal disetujui per tingkat (UI-ADM-09). */
export async function GET() {
  return adminRoute(QUESTION_ROLES, () => getBankMeta());
}
