import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { errorResponse } from "@/server/lib/errors";
import { sendExamReminders } from "@/server/modules/exams/reminders";
import { sendEventReminders } from "@/server/modules/competitions/reminders";

/**
 * Cron pengingat H-1 (idempoten, aman dipanggil berulang). Contoh jadwal: tiap hari 09:00 WIB (02:00 UTC).
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://.../api/cron/exam-reminders
 * Tanpa CRON_SECRET di server, endpoint selalu menolak (401).
 */
function authorized(request: Request) {
  if (!env.CRON_SECRET) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request)) return Response.json({ error: { code: "UNAUTHENTICATED", message: "unauthorized" } }, { status: 401 });
  try {
    const [exam, event] = await Promise.all([sendExamReminders(null), sendEventReminders()]);
    return Response.json({ job: "exam-reminders", ...exam, eventReminders: event, at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
