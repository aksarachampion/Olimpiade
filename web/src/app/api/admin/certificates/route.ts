import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute, searchParamsObject } from "@/server/lib/admin-route";
import { getCertificateOverview, listSubjectCertificates } from "@/server/modules/certificates/admin-view";

const querySchema = z.object({ competitionId: z.string().uuid().optional(), competitionSubjectId: z.string().uuid().optional() });

/**
 * GET ?competitionId=…          → ringkasan sertifikat per jadwal mapel + template event.
 * GET ?competitionSubjectId=…   → daftar sertifikat satu jadwal mapel.
 * Penerbitan: POST /api/admin/ranking { action: "issue" }.
 */
export async function GET(request: Request) {
  return adminRoute(STAFF_ROLES, async () => {
    const q = querySchema.parse(searchParamsObject(request));
    if (q.competitionSubjectId) return { certificates: await listSubjectCertificates(q.competitionSubjectId) };
    return getCertificateOverview(q.competitionId);
  });
}
