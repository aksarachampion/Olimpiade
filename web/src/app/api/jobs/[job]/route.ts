import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { errorResponse } from "@/server/lib/errors";
import { autoSubmitOverdue } from "@/server/modules/exams/service";
import { expireOverduePayments } from "@/server/modules/payments/service";
import { sendEventReminders } from "@/server/modules/competitions/reminders";

/**
 * Job terjadwal, dipanggil cron server (mis. tiap 1 menit):
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://.../api/jobs/expire-payments
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://.../api/jobs/auto-submit
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://.../api/jobs/event-reminders
 */
const JOBS: Record<string, () => Promise<number>> = {
  "expire-payments": () => expireOverduePayments(),
  "auto-submit": () => autoSubmitOverdue(),
  "event-reminders": async () => (await sendEventReminders()).sent,
};

function authorized(request: NextRequest) {
  if (!env.CRON_SECRET) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: NextRequest, ctx: RouteContext<"/api/jobs/[job]">) {
  if (!authorized(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { job } = await ctx.params;
  const run = JOBS[job];
  if (!run) return Response.json({ error: "job tidak dikenal" }, { status: 404 });
  try {
    const processed = await run();
    return Response.json({ job, processed, at: new Date() });
  } catch (err) {
    return errorResponse(err);
  }
}
