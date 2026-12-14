import { z } from "zod";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { AppError, errorResponse } from "@/server/lib/errors";
import { writeAudit } from "@/server/lib/audit";
import { isValidAgendaRange } from "@/server/modules/calendar/policies";
import { deriveEventAgendas, deriveSubjectAgendas, overlapsRange } from "@/server/modules/calendar/derive";

const category = z.enum(["REGISTRATION_OPENING", "REGISTRATION_CLOSING", "PAYMENT_PERIOD", "SUBJECT_SELECTION", "PARTICIPANT_ANNOUNCEMENT", "COMPETITION_EXAM", "RESULT_ANNOUNCEMENT", "CERTIFICATE_DISTRIBUTION", "OTHER"]);
const agendaStatus = z.enum(["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]);
const agendaInput = z.object({
  title: z.string().trim().min(3).max(180),
  category,
  startAt: z.iso.datetime({ offset: true }),
  endAt: z.iso.datetime({ offset: true }),
  description: z.string().trim().max(3000).optional().nullable(),
  status: z.enum(["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]).default("SCHEDULED"),
  audience: z.enum(["INTERNAL", "PARTICIPANTS"]).default("INTERNAL"),
  note: z.string().trim().max(1000).optional().nullable(),
});

export async function GET(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const parsedCategory = params.get("category") ? category.safeParse(params.get("category")) : null;
  const parsedStatus = params.get("status") ? agendaStatus.safeParse(params.get("status")) : null;
  const parsedStart = params.get("start") ? z.iso.datetime({ offset: true }).safeParse(params.get("start")) : null;
  const parsedEnd = params.get("end") ? z.iso.datetime({ offset: true }).safeParse(params.get("end")) : null;
  if ((parsedCategory && !parsedCategory.success) || (parsedStatus && !parsedStatus.success) || (parsedStart && !parsedStart.success) || (parsedEnd && !parsedEnd.success)) return Response.json({ error: { code: "VALIDATION", message: "Filter kalender tidak valid." } }, { status: 422 });
  if (parsedStart?.success && parsedEnd?.success && new Date(parsedStart.data) > new Date(parsedEnd.data)) return Response.json({ error: { code: "VALIDATION", message: "Rentang kalender tidak valid." } }, { status: 422 });
  const start = params.get("start");
  const end = params.get("end");
  try {
    const agendas = await db.calendarAgenda.findMany({
      where: {
        ...(start || end ? { AND: [{ ...(start ? { endAt: { gte: new Date(start) } } : {}) }, { ...(end ? { startAt: { lte: new Date(end) } } : {}) }] } : {}),
        ...(parsedCategory?.success ? { category: parsedCategory.data } : {}),
        ...(parsedStatus?.success ? { status: parsedStatus.data } : {}),
      },
      include: { createdBy: { select: { id: true, name: true } }, updatedBy: { select: { id: true, name: true } } },
      orderBy: { startAt: "asc" },
    });
    // Agenda turunan: jadwal event & ujian dibaca langsung dari sumbernya (tanpa tabel sinkron).
    const now = new Date();
    const rangeStart = start ? new Date(start) : null;
    const rangeEnd = end ? new Date(end) : null;
    const [events, subjects] = await Promise.all([
      db.competition.findMany({ take: 500, select: { id: true, name: true, status: true, registrationOpenAt: true, registrationCloseAt: true, eventStartAt: true, eventEndAt: true, resultAnnounceAt: true } }),
      db.competitionSubject.findMany({ take: 2000, select: { id: true, competitionId: true, windowStartAt: true, windowEndAt: true, status: true, subject: { select: { name: true } }, competition: { select: { name: true, status: true } } } }),
    ]);
    const derived = [...deriveEventAgendas(events, now, true), ...deriveSubjectAgendas(subjects, now, true)].filter((d) =>
      overlapsRange(d.startAt, d.endAt, rangeStart, rangeEnd) &&
      (!parsedCategory?.success || d.category === parsedCategory.data) &&
      (!parsedStatus?.success || d.status === parsedStatus.data),
    );
    const manual = agendas.map((a) => ({ ...a, source: "MANUAL" as const, readOnly: false as const }));
    const merged = [...manual, ...derived].sort((x, y) => new Date(x.startAt).getTime() - new Date(y.startAt).getTime());
    return Response.json({ agendas: merged });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  try {
    const input = agendaInput.parse(await request.json());
    const startAt = new Date(input.startAt); const endAt = new Date(input.endAt);
    if (!isValidAgendaRange(startAt, endAt)) return Response.json({ error: { code: "VALIDATION", message: "Tanggal atau waktu agenda tidak valid." } }, { status: 422 });
    const agenda = await db.$transaction(async (tx) => {
      const lockKey = `${input.category}:${input.title.toLowerCase()}:${startAt.toISOString()}:${endAt.toISOString()}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 568121))`;
      const duplicate = await tx.calendarAgenda.findFirst({ where: { title: { equals: input.title, mode: "insensitive" }, category: input.category, startAt, endAt, status: { not: "CANCELLED" } }, select: { id: true } });
      if (duplicate) throw new AppError("CONFLICT", "Agenda serupa pada waktu tersebut sudah ada.");
      const row = await tx.calendarAgenda.create({ data: { ...input, startAt, endAt, timezone: "Asia/Jakarta", createdById: actor.id, updatedById: actor.id } });
      await writeAudit(tx, { actor, action: "CALENDAR.CREATE", entityType: "calendar_agendas", entityId: row.id, after: row });
      return row;
    });
    return Response.json({ agenda }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
