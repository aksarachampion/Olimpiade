import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { previewExamReminders, sendExamReminders } from "@/server/modules/exams/reminders";
import { bodyOf, mutationRoute } from "@/server/modules/questions/http";

const schema = z.object({ expected: z.coerce.number().int().min(0) });

/** Pratinjau pengingat H-1: jumlah peserta yang akan menerima per jadwal mapel besok (tidak mengirim apa pun). */
export async function GET() {
  return adminRoute(STAFF_ROLES, () => previewExamReminders());
}

/** Kirim pengingat H-1 (in-app + email). `expected` = jumlah di pratinjau; bila berubah, dibatalkan. */
export async function POST(request: Request) {
  return mutationRoute(request, STAFF_ROLES, async (actor) => {
    const { expected } = schema.parse(await bodyOf(request));
    return sendExamReminders(actor, { expected });
  });
}
