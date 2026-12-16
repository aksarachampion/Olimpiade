// Bentuk data monitor ujian admin. Diisi dari GET /api/admin/exams/overview (data server, bukan simulasi).

export type PackageStatus = "DRAFT" | "REVIEW" | "APPROVED" | "LOCKED";
export type WindowStatus = "SCHEDULED" | "OPEN" | "CLOSED";

export type ExamWindow = {
  id: string;
  subjectId: string;
  levelCode: string;
  levelName: string;
  subjectName: string;
  /** ISO +07:00; string kosong = belum dijadwalkan. */
  windowStart: string;
  startClose: string;
  windowEnd: string;
  duration: number;
  questionCount: number;
  packageStatus: PackageStatus;
  windowStatus: WindowStatus;
  registered: number;
  submitted: number;
  eventId: string;
  eventName: string;
};

export type SessionStatus = "NOT_STARTED" | "IN_PROGRESS" | "SUBMITTED" | "ABSENT" | "VOID";
export type Connection = "ONLINE" | "UNSTABLE" | "OFFLINE";

export type TimelineItem = { at: string; text: string; tone: "default" | "warning" | "danger" | "success" };

export type ExamSession = {
  id: string;
  windowId: string;
  participantNo: string;
  name: string;
  school: string;
  city: string;
  status: SessionStatus;
  submitMode?: "MANUAL" | "AUTO";
  /** "HH:MM" WIB; kosong jika belum mulai. */
  startedAt: string;
  /** "HH:MM" WIB; batas selesai sesi (sudah termasuk perpanjangan). */
  deadlineAt: string;
  submittedAt: string;
  answered: number;
  lastSave: string;
  tabSwitches: number;
  offline: number;
  deviceChanges: number;
  connection: Connection;
  extraMinutes: number;
  device: string;
  /** Sesi berjalan yang terikat ke satu perangkat (bisa dibuka panitia). */
  deviceLocked: boolean;
  reviewRequired: boolean;
  voidReason?: string;
  timeline: TimelineItem[];
};

export type SeriesPoint = { minute: string; saves: number; errors: number };

export type ExamOverview = {
  serverNow: string;
  /** "HH:MM" WIB jam server saat data diambil. */
  clock: string;
  violationReviewThreshold: number;
  windows: ExamWindow[];
  sessions: ExamSession[];
  series: Record<string, SeriesPoint[]>;
};
