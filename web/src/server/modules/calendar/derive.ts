/**
 * Agenda turunan: kalender membaca langsung dari jadwal event dan mapel (tanpa tabel sinkron).
 * Status tampilan diturunkan dari waktu server; status tersimpan tidak diubah.
 */

export type AgendaCategory =
  | "REGISTRATION_OPENING"
  | "REGISTRATION_CLOSING"
  | "COMPETITION_EXAM"
  | "RESULT_ANNOUNCEMENT"
  | "OTHER";
export type AgendaStatus = "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export type AgendaSource = "MANUAL" | "EVENT" | "UJIAN";

export type DerivedAgenda = {
  id: string;
  title: string;
  category: AgendaCategory;
  startAt: Date;
  endAt: Date;
  description: string | null;
  status: AgendaStatus;
  source: Exclude<AgendaSource, "MANUAL">;
  readOnly: true;
  eventId: string;
  eventName: string;
};

/** Status dari waktu server: sebelum mulai → terjadwal, di dalam rentang → berlangsung, setelahnya → selesai. */
export function agendaStatusAt(start: Date, end: Date, now: Date, cancelled = false): AgendaStatus {
  if (cancelled) return "CANCELLED";
  if (now.getTime() < start.getTime()) return "SCHEDULED";
  if (now.getTime() <= end.getTime()) return "IN_PROGRESS";
  return "COMPLETED";
}

type EventRow = {
  id: string;
  name: string;
  status: string;
  registrationOpenAt: Date | null;
  registrationCloseAt: Date | null;
  eventStartAt: Date | null;
  eventEndAt: Date | null;
  resultAnnounceAt: Date | null;
};

type SubjectRow = {
  id: string;
  competitionId: string;
  windowStartAt: Date;
  windowEndAt: Date;
  status: string;
  subject: { name: string };
  competition: { name: string; status: string };
};

/** Agenda turunan dari jadwal event. Event DRAFT tidak ditampilkan. */
/** includeDraft: kalender admin menampilkan jadwal event draf; kalender peserta tidak. */
export function deriveEventAgendas(events: EventRow[], now: Date, includeDraft = false): DerivedAgenda[] {
  const out: DerivedAgenda[] = [];
  for (const e of events) {
    if (e.status === "DRAFT" && !includeDraft) continue;
    const cancelled = e.status === "ARCHIVED";
    const push = (key: string, category: AgendaCategory, title: string, start: Date | null, end: Date | null) => {
      if (!start) return;
      const endAt = end ?? start;
      out.push({
        id: `event:${e.id}:${key}`,
        title,
        category,
        startAt: start,
        endAt,
        description: null,
        status: agendaStatusAt(start, endAt, now, cancelled),
        source: "EVENT",
        readOnly: true,
        eventId: e.id,
        eventName: e.name,
      });
    };
    push("registration-open", "REGISTRATION_OPENING", `Pendaftaran dibuka · ${e.name}`, e.registrationOpenAt, null);
    push("registration-close", "REGISTRATION_CLOSING", `Pendaftaran ditutup · ${e.name}`, e.registrationCloseAt, null);
    push("event", "COMPETITION_EXAM", `Event berlangsung · ${e.name}`, e.eventStartAt, e.eventEndAt);
    push("result", "RESULT_ANNOUNCEMENT", `Pengumuman hasil · ${e.name}`, e.resultAnnounceAt, null);
  }
  return out;
}

/** Agenda turunan dari jadwal ujian per mapel. Mapel yang sudah dinilai/diumumkan dianggap selesai. */
export function deriveSubjectAgendas(rows: SubjectRow[], now: Date, includeDraft = false): DerivedAgenda[] {
  return rows
    .filter((r) => includeDraft || r.competition.status !== "DRAFT")
    .map((r) => {
      const done = ["CLOSED", "SCORED", "RANKED", "PUBLISHED"].includes(r.status);
      return {
        id: `ujian:${r.id}`,
        title: `Ujian ${r.subject.name} · ${r.competition.name}`,
        category: "COMPETITION_EXAM" as const,
        startAt: r.windowStartAt,
        endAt: r.windowEndAt,
        description: null,
        status: done ? "COMPLETED" : agendaStatusAt(r.windowStartAt, r.windowEndAt, now),
        source: "UJIAN" as const,
        readOnly: true as const,
        eventId: r.competitionId,
        eventName: r.competition.name,
      };
    });
}

/** Rentang overlap untuk filter kalender (inklusif). */
export function overlapsRange(startAt: Date, endAt: Date, rangeStart: Date | null, rangeEnd: Date | null) {
  if (rangeStart && endAt.getTime() < rangeStart.getTime()) return false;
  if (rangeEnd && startAt.getTime() > rangeEnd.getTime()) return false;
  return true;
}
