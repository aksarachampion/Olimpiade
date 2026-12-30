import { excludeDemoCompetitions } from "@/lib/demo-event";
import { db } from "@/server/db";
import { deriveEventAgendas, deriveSubjectAgendas, type AgendaCategory } from "@/server/modules/calendar/derive";

const categoryLabels: Record<string, string> = {
  REGISTRATION_OPENING: "Pendaftaran dibuka",
  REGISTRATION_CLOSING: "Pendaftaran ditutup",
  PAYMENT_PERIOD: "Periode pembayaran",
  SUBJECT_SELECTION: "Pemilihan mata pelajaran",
  PARTICIPANT_ANNOUNCEMENT: "Pengumuman peserta",
  COMPETITION_EXAM: "Jadwal ujian",
  RESULT_ANNOUNCEMENT: "Pengumuman hasil",
};

/** Warna per kelompok: pendaftaran (biru), ujian (kuning), pengumuman hasil (hijau). */
const categoryTone: Partial<Record<AgendaCategory, string>> = {
  REGISTRATION_OPENING: "bg-brand-blue-soft text-brand-blue-deep",
  REGISTRATION_CLOSING: "bg-brand-blue-soft text-brand-blue-deep",
  COMPETITION_EXAM: "bg-warning-soft text-warning",
  RESULT_ANNOUNCEMENT: "bg-success-soft text-success",
};

const dayFormat = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Rentang tanggal dan jam WIB, mis. "27 Des 2026 · 08.00–10.00 WIB" atau "1 Des – 6 Des 2026". */
function rangeLabel(start: Date, end: Date) {
  const sameDay = dayFormat.format(start) === dayFormat.format(end);
  if (start.getTime() === end.getTime()) return `${dayFormat.format(start)} · ${timeFormat.format(start)} WIB`;
  if (sameDay) return `${dayFormat.format(start)} · ${timeFormat.format(start)}–${timeFormat.format(end)} WIB`;
  return `${dayFormat.format(start)} – ${dayFormat.format(end)}`;
}

/**
 * Jadwal mendatang untuk peserta. Menggabungkan agenda manual (audience PARTICIPANTS) dengan
 * agenda turunan langsung dari event dan jadwal mapel. Tidak ada tabel sinkronisasi.
 * Jadwal ujian mapel dibatasi: event yang sudah didaftar → hanya mapel milik peserta;
 * event lain → hanya mapel jenjang peserta.
 */
export async function ParticipantAgenda({ userId, levelCode, levelName }: { userId: string | null; levelCode: string | null; levelName: string | null }) {
  const now = new Date();
  const [manual, events, subjects, mine] = await Promise.all([
    db.calendarAgenda.findMany({
      where: { audience: "PARTICIPANTS", status: { in: ["SCHEDULED", "IN_PROGRESS"] }, endAt: { gte: now } },
      select: { id: true, title: true, category: true, startAt: true, endAt: true, description: true },
      orderBy: { startAt: "asc" }, take: 10,
    }),
    db.competition.findMany({
      where: { ...excludeDemoCompetitions, status: { in: ["PUBLISHED", "REGISTRATION_CLOSED", "ONGOING", "COMPLETED"] } }, take: 100,
      select: { id: true, name: true, status: true, registrationOpenAt: true, registrationCloseAt: true, eventStartAt: true, eventEndAt: true, resultAnnounceAt: true },
    }),
    db.competitionSubject.findMany({
      where: { competition: { ...excludeDemoCompetitions, status: { in: ["PUBLISHED", "REGISTRATION_CLOSED", "ONGOING", "COMPLETED"] } } }, take: 500,
      select: { id: true, competitionId: true, windowStartAt: true, windowEndAt: true, status: true, subject: { select: { name: true, educationLevel: { select: { code: true, name: true } } } }, competition: { select: { name: true, status: true } } },
    }),
    userId
      ? db.registrationSubject.findMany({
          where: { registration: { userId, status: { not: "CANCELLED" } } },
          select: { competitionSubjectId: true, registration: { select: { competitionId: true } } },
        })
      : Promise.resolve([]),
  ]);
  const registeredEvents = new Set(mine.map((m) => m.registration.competitionId));
  const mySubjects = new Set(mine.map((m) => m.competitionSubjectId));
  const relevantSubjects = subjects
    .filter((s) => (registeredEvents.has(s.competitionId) ? mySubjects.has(s.id) : !levelCode || s.subject.educationLevel.code === levelCode))
    .map((s) => ({ ...s, subject: { name: `${s.subject.name} (${s.subject.educationLevel.name})` } }));
  const derived = [...deriveEventAgendas(events, now), ...deriveSubjectAgendas(relevantSubjects, now)];
  const items = [
    ...manual.map((a) => ({ id: a.id, title: a.title, category: a.category as AgendaCategory, startAt: a.startAt, endAt: a.endAt, description: a.description })),
    ...derived.map((d) => ({ id: d.id, title: d.title, category: d.category, startAt: d.startAt, endAt: d.endAt, description: d.description })),
  ]
    .filter((x) => x.endAt >= now)
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
    .slice(0, 6);
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="participant-agenda-title" className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-5 sm:p-6">
      <div><h2 id="participant-agenda-title" className="text-lg font-bold">Jadwal mendatang</h2><p className="text-sm text-ink-muted">Pendaftaran, ujian, dan pengumuman{levelName ? ` untuk jenjang ${levelName}` : ""}. Jadwal ujian hanya menampilkan mapel jenjangmu atau mapel yang kamu daftar.</p></div>
      <ul className="grid gap-3 md:grid-cols-2">
        {items.map((item) => (
          <li key={item.id} className="flex gap-3 rounded-2xl bg-canvas p-4">
            <span className={`flex size-12 flex-none flex-col items-center justify-center rounded-xl text-center text-[11px] font-semibold leading-tight ${categoryTone[item.category] ?? "bg-brand-blue-soft text-brand-blue-deep"}`}>
              {new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", day: "2-digit" }).format(item.startAt)}
              <span className="text-[10px] font-medium">{new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", month: "short" }).format(item.startAt)}</span>
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-xs font-semibold text-ink-muted">{categoryLabels[item.category] ?? item.category}</span>
              <span className="font-semibold leading-snug">{item.title}</span>
              <span className="text-xs text-ink-muted">{rangeLabel(item.startAt, item.endAt)}</span>
              {item.description && <span className="text-xs text-ink-muted">{item.description}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
