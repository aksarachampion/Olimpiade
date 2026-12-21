import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { listExamFeedback } from "@/server/modules/feedback/service";

/** Daftar masukan peserta setelah ujian (opsional `?event=<id>`). */
export async function GET(request: Request) {
  const eventId = new URL(request.url).searchParams.get("event") || undefined;
  return adminRoute(STAFF_ROLES, async () => ({ rows: await listExamFeedback(eventId) }));
}
