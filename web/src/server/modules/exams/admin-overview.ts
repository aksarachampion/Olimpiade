import "server-only";
import { db } from "@/server/db";
import { getSetting } from "@/server/lib/settings";

/**
 * Data halaman admin "Manajemen Ujian" dari database (bukan simulasi).
 * Semua waktu dihitung dari jam SERVER. Keluaran dipetakan ke bentuk yang dipakai monitor admin.
 */

const WIB_MS = 7 * 3600_000;

/** "HH:MM" WIB dari instant. */
const hm = (d: Date) => new Date(d.getTime() + WIB_MS).toISOString().slice(11, 16);
/** Waktu dinding WIB, format ISO dengan offset +07:00. */
const wibIso = (d: Date) => new Date(d.getTime() + WIB_MS).toISOString().slice(0, 19) + "+07:00";

const SUBMITTED_STATUSES = ["SUBMITTED", "SCORED"] as const;

type Tone = "default" | "warning" | "danger" | "success";
type TimelineItem = { at: string; text: string; tone: Tone };

const EVENT_TONE: Record<string, Tone> = {
  OFFLINE: "danger",
  VISIBILITY_HIDDEN: "warning",
  WINDOW_BLUR: "warning",
  MULTI_TAB_DETECTED: "warning",
  FULLSCREEN_EXIT: "warning",
  COPY_ATTEMPT: "warning",
  CUT_ATTEMPT: "warning",
  PASTE_ATTEMPT: "warning",
  CONTEXT_MENU_ATTEMPT: "warning",
  DRAG_ATTEMPT: "warning",
  RECONNECT: "success",
  RESUME: "success",
  VISIBILITY_VISIBLE: "success",
  WINDOW_FOCUS: "success",
};

const EVENT_TEXT: Record<string, string> = {
  VISIBILITY_HIDDEN: "Tab/aplikasi disembunyikan",
  VISIBILITY_VISIBLE: "Kembali ke ujian",
  WINDOW_BLUR: "Jendela kehilangan fokus",
  WINDOW_FOCUS: "Jendela kembali fokus",
  FULLSCREEN_EXIT: "Keluar layar penuh",
  RECONNECT: "Tersambung kembali",
  OFFLINE: "Koneksi terputus",
  RESUME: "Koneksi pulih",
  MULTI_TAB_DETECTED: "Percobaan dari perangkat/tab lain",
  COPY_ATTEMPT: "Percobaan salin",
  CUT_ATTEMPT: "Percobaan potong",
  PASTE_ATTEMPT: "Percobaan tempel",
  CONTEXT_MENU_ATTEMPT: "Klik kanan pada konten soal",
  DRAG_ATTEMPT: "Percobaan menyeret konten soal",
};

export type AdminWindowDto = {
  id: string;
  subjectId: string;
  levelCode: string;
  levelName: string;
  subjectName: string;
  windowStart: string;
  startClose: string;
  windowEnd: string;
  duration: number;
  questionCount: number;
  packageStatus: "DRAFT" | "REVIEW" | "APPROVED" | "LOCKED";
  windowStatus: "SCHEDULED" | "OPEN" | "CLOSED";
  registered: number;
  submitted: number;
  eventId: string;
  eventName: string;
};

export type AdminSessionDto = {
  id: string;
  windowId: string;
  participantNo: string;
  name: string;
  school: string;
  city: string;
  status: "NOT_STARTED" | "IN_PROGRESS" | "SUBMITTED" | "ABSENT" | "VOID";
  submitMode?: "MANUAL" | "AUTO";
  startedAt: string;
  deadlineAt: string;
  submittedAt: string;
  answered: number;
  lastSave: string;
  tabSwitches: number;
  offline: number;
  deviceChanges: number;
  connection: "ONLINE" | "UNSTABLE" | "OFFLINE";
  extraMinutes: number;
  device: string;
  /** Sesi berjalan yang terikat ke satu perangkat (activeClientId terisi). */
  deviceLocked: boolean;
  reviewRequired: boolean;
  timeline: TimelineItem[];
};

export async function getAdminExamOverview(now = new Date()) {
  const [heartbeat, reviewThreshold] = await Promise.all([
    getSetting("exam.heartbeat_seconds"),
    getSetting("exam.violation_review_threshold"),
  ]);
  const staleBefore = new Date(now.getTime() - heartbeat * 2000);

  const subjects = await db.competitionSubject.findMany({
    where: { competition: { status: { notIn: ["DRAFT", "ARCHIVED"] } } },
    orderBy: [{ windowStartAt: "asc" }],
    select: {
      id: true,
      subjectId: true,
      windowStartAt: true,
      startCloseAt: true,
      windowEndAt: true,
      durationMinutes: true,
      questionCount: true,
      packageStatus: true,
      competition: { select: { id: true, name: true } },
      subject: { select: { name: true, educationLevel: { select: { code: true, name: true } } } },
    },
  });
  const ids = subjects.map((s) => s.id);

  const registeredRows = ids.length
    ? await db.registrationSubject.groupBy({
        by: ["competitionSubjectId"],
        where: { competitionSubjectId: { in: ids }, registration: { status: "ACTIVE" } },
        _count: { _all: true },
      })
    : [];
  const registeredBy = new Map(registeredRows.map((r) => [r.competitionSubjectId, r._count._all]));

  const windows: AdminWindowDto[] = subjects.map((s) => {
    const windowStatus: AdminWindowDto["windowStatus"] =
      now < s.windowStartAt ? "SCHEDULED" : now <= s.windowEndAt ? "OPEN" : "CLOSED";
    return {
      id: s.id,
      subjectId: s.subjectId,
      levelCode: s.subject.educationLevel.code,
      levelName: s.subject.educationLevel.name,
      subjectName: s.subject.name,
      windowStart: wibIso(s.windowStartAt),
      startClose: wibIso(s.startCloseAt),
      windowEnd: wibIso(s.windowEndAt),
      duration: s.durationMinutes,
      questionCount: s.questionCount,
      // Di database: DRAFT | VALIDATED | LOCKED. VALIDATED ditampilkan sebagai "Disetujui".
      packageStatus: s.packageStatus === "VALIDATED" ? "APPROVED" : s.packageStatus,
      windowStatus,
      registered: registeredBy.get(s.id) ?? 0,
      submitted: 0,
      eventId: s.competition.id,
      eventName: s.competition.name,
    };
  });

  // Roster hanya untuk jendela yang sudah dimulai (OPEN atau CLOSED).
  const started = windows.filter((w) => w.windowStatus !== "SCHEDULED");
  const startedIds = started.map((w) => w.id);
  const closeAtBy = new Map(subjects.map((s) => [s.id, s.startCloseAt]));

  const registrations = startedIds.length
    ? await db.registrationSubject.findMany({
        where: { competitionSubjectId: { in: startedIds }, registration: { status: "ACTIVE" } },
        select: {
          competitionSubjectId: true,
          registration: { select: { fullNameSnapshot: true, schoolNameSnapshot: true } },
          examSession: {
            select: {
              id: true,
              status: true,
              startedAt: true,
              deadlineAt: true,
              submittedAt: true,
              submitType: true,
              lastHeartbeatAt: true,
              violationCount: true,
              extendedMinutes: true,
              activeClientId: true,
              _count: { select: { answers: true } },
            },
          },
        },
        orderBy: { registration: { fullNameSnapshot: "asc" } },
      })
    : [];

  const sessionIds = registrations.flatMap((r) => (r.examSession ? [r.examSession.id] : []));
  const [lastSaves, events] = sessionIds.length
    ? await Promise.all([
        db.examAnswer.groupBy({
          by: ["examSessionId"],
          where: { examSessionId: { in: sessionIds } },
          _max: { answeredAt: true },
        }),
        db.examEvent.findMany({
          where: { examSessionId: { in: sessionIds } },
          orderBy: { serverReceivedAt: "asc" },
          select: { examSessionId: true, eventType: true, serverReceivedAt: true, payload: true },
          take: 20000,
        }),
      ])
    : [[], []];
  const lastSaveBy = new Map(lastSaves.map((l) => [l.examSessionId, l._max.answeredAt]));
  const timelineBy = new Map<string, TimelineItem[]>();
  const offlineBy = new Map<string, number>();
  const deviceChangesBy = new Map<string, number>();
  for (const e of events) {
    const list = timelineBy.get(e.examSessionId) ?? [];
    const shortcut =
      e.payload && typeof e.payload === "object" && !Array.isArray(e.payload) &&
      "shortcut" in e.payload && typeof e.payload.shortcut === "string"
        ? ` (${e.payload.shortcut})`
        : "";
    list.push({
      at: hm(e.serverReceivedAt),
      text: `${EVENT_TEXT[e.eventType] ?? e.eventType}${shortcut}`,
      tone: EVENT_TONE[e.eventType] ?? "default",
    });
    timelineBy.set(e.examSessionId, list);
    if (e.eventType === "OFFLINE") offlineBy.set(e.examSessionId, (offlineBy.get(e.examSessionId) ?? 0) + 1);
    if (e.eventType === "MULTI_TAB_DETECTED") {
      deviceChangesBy.set(e.examSessionId, (deviceChangesBy.get(e.examSessionId) ?? 0) + 1);
    }
  }

  const sessions: AdminSessionDto[] = registrations.map((r, i) => {
    const s = r.examSession;
    const base = {
      windowId: r.competitionSubjectId,
      participantNo: `P-${String(i + 1).padStart(3, "0")}`,
      name: r.registration.fullNameSnapshot,
      school: r.registration.schoolNameSnapshot,
      city: "",
      device: "—",
      deviceChanges: 0,
      deviceLocked: false,
      reviewRequired: false,
      timeline: [] as TimelineItem[],
    };
    if (!s) {
      const closeAt = closeAtBy.get(r.competitionSubjectId);
      const absent = closeAt !== undefined && now > closeAt;
      return {
        ...base,
        id: `rs-${r.competitionSubjectId}-${i}`,
        status: absent ? "ABSENT" : "NOT_STARTED",
        startedAt: "",
        deadlineAt: "",
        submittedAt: "",
        answered: 0,
        lastSave: "",
        tabSwitches: 0,
        offline: 0,
        connection: "ONLINE",
        extraMinutes: 0,
      };
    }
    const isSubmitted = (SUBMITTED_STATUSES as readonly string[]).includes(s.status);
    const connection: AdminSessionDto["connection"] =
      s.status === "IN_PROGRESS" && (!s.lastHeartbeatAt || s.lastHeartbeatAt < staleBefore) ? "OFFLINE" : "ONLINE";
    const lastSave = lastSaveBy.get(s.id);
    return {
      ...base,
      id: s.id,
      status: s.status === "IN_PROGRESS" ? "IN_PROGRESS" : s.status === "VOID" ? "VOID" : "SUBMITTED",
      submitMode: isSubmitted ? (s.submitType === "AUTO" ? "AUTO" : "MANUAL") : undefined,
      startedAt: hm(s.startedAt),
      deadlineAt: hm(s.deadlineAt),
      submittedAt: s.submittedAt ? hm(s.submittedAt) : "",
      answered: s._count.answers,
      lastSave: lastSave ? hm(lastSave) : "",
      tabSwitches: s.violationCount,
      offline: offlineBy.get(s.id) ?? 0,
      deviceChanges: deviceChangesBy.get(s.id) ?? 0,
      connection,
      extraMinutes: s.extendedMinutes,
      deviceLocked: s.status === "IN_PROGRESS" && !!s.activeClientId,
      reviewRequired: s.violationCount >= reviewThreshold,
      timeline: [
        { at: hm(s.startedAt), text: "Mulai ujian", tone: "default" as Tone },
        ...(timelineBy.get(s.id) ?? []),
        ...(s.submittedAt ? [{ at: hm(s.submittedAt), text: "Dikumpulkan", tone: "success" as Tone }] : []),
      ]
        .sort((a, b) => a.at.localeCompare(b.at))
        .slice(-50),
    };
  });

  // Seri autosave per menit (30 menit terakhir): jawaban tersimpan dan kejadian koneksi terputus.
  const since = new Date(now.getTime() - 30 * 60_000);
  const recentAnswers = startedIds.length
    ? await db.examAnswer.findMany({
        where: { answeredAt: { gte: since }, examSession: { competitionSubjectId: { in: startedIds } } },
        select: { answeredAt: true, examSession: { select: { competitionSubjectId: true } } },
      })
    : [];
  const minuteKey = (d: Date) => Math.floor(d.getTime() / 60_000);
  const nowMinute = minuteKey(now);
  const series: Record<string, { minute: string; saves: number; errors: number }[]> = {};
  for (const wid of startedIds) {
    series[wid] = Array.from({ length: 30 }, (_, k) => {
      const m = nowMinute - (29 - k);
      return { minute: hm(new Date(m * 60_000)), saves: 0, errors: 0 };
    });
  }
  for (const a of recentAnswers) {
    const wid = a.examSession.competitionSubjectId;
    const k = 29 - (nowMinute - minuteKey(a.answeredAt));
    if (series[wid] && k >= 0 && k < 30) series[wid][k].saves += 1;
  }
  const windowOfSession = new Map(
    registrations.flatMap((r) => (r.examSession ? [[r.examSession.id, r.competitionSubjectId] as const] : [])),
  );
  for (const e of events) {
    if (e.eventType !== "OFFLINE" || e.serverReceivedAt < since) continue;
    const wid = windowOfSession.get(e.examSessionId);
    const k = 29 - (nowMinute - minuteKey(e.serverReceivedAt));
    if (wid && series[wid] && k >= 0 && k < 30) series[wid][k].errors += 1;
  }

  // Jumlah terkumpul per jendela.
  const submittedBy = new Map<string, number>();
  for (const x of sessions) {
    if (x.status === "SUBMITTED") submittedBy.set(x.windowId, (submittedBy.get(x.windowId) ?? 0) + 1);
  }
  for (const w of windows) w.submitted = submittedBy.get(w.id) ?? 0;

  return { serverNow: now.toISOString(), clock: hm(now), violationReviewThreshold: reviewThreshold, windows, sessions, series };
}
