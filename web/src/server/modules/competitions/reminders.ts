import "server-only";
import { db } from "@/server/db";
import { eventReminderRange } from "@/lib/competition-policies";

/** Notifikasi idempoten untuk event yang dimulai sekitar satu jam lagi. */
export async function sendEventReminders(now = new Date()) {
  const { start, end } = eventReminderRange(now);
  const competitions = await db.competition.findMany({
    where: {
      status: { in: ["PUBLISHED", "REGISTRATION_CLOSED", "ONGOING"] },
      eventStartAt: { gte: start, lt: end },
    },
    select: { id: true, name: true, eventStartAt: true },
    orderBy: { eventStartAt: "asc" },
  });
  const results: { competitionId: string; sent: number }[] = [];

  for (const competition of competitions) {
    const eventStartAt = competition.eventStartAt;
    if (!eventStartAt) continue;
    const templateCode = `EVENT_REMINDER_1H:${competition.id}:${eventStartAt.toISOString()}`;
    const sent = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${templateCode}))`;
      const [registrations, existing] = await Promise.all([
        tx.registration.findMany({
          where: {
            competitionId: competition.id,
            status: "ACTIVE",
            user: { role: "PARTICIPANT", anonymizedAt: null, status: { notIn: ["DEACTIVATED", "SUSPENDED"] } },
          },
          select: { userId: true },
        }),
        tx.notification.findMany({ where: { templateCode, channel: "IN_APP" }, select: { userId: true } }),
      ]);
      const alreadySent = new Set(existing.map((item) => item.userId));
      const userIds = [...new Set(registrations.map((item) => item.userId))].filter((userId) => !alreadySent.has(userId));
      if (userIds.length === 0) return 0;
      const createdAt = new Date();
      await tx.notification.createMany({
        data: userIds.map((userId) => ({
          userId,
          channel: "IN_APP" as const,
          templateCode,
          title: `Event ${competition.name} dimulai sekitar satu jam lagi`,
          body: `Persiapkan diri. Event ${competition.name} dimulai pukul ${eventStartAt.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta" })} WIB.`,
          linkUrl: "/event",
          deliveryStatus: "SENT" as const,
          sentAt: createdAt,
        })),
      });
      return userIds.length;
    });
    results.push({ competitionId: competition.id, sent });
  }
  return { competitions: results, sent: results.reduce((total, item) => total + item.sent, 0) };
}
