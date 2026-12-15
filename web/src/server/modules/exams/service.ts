import "server-only";
import { z } from "zod";
import { Prisma, type ExamEventType } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { getSetting } from "@/server/lib/settings";
import { awardPoints } from "@/server/modules/loyalty/service";
import { notify } from "@/server/modules/notifications/service";
import { scoreSession } from "@/server/modules/scoring/service";
import { SESSION_REASON_MIN, planExtension, planReset } from "./session-policy";

/**
 * M-09 Mesin ujian. Semua waktu memakai jam SERVER (WV-22), bukan jam browser.
 * - Satu sesi per mapel per peserta (UQ-22) → klik "Mulai" berulang aman.
 * - Jawaban di-UPSERT per nomor dengan client_seq (jawaban lama tidak menimpa yang baru).
 * - Kunci jawaban (is_correct) TIDAK PERNAH dikirim ke browser.
 */

const VIOLATIONS: ExamEventType[] = ["VISIBILITY_HIDDEN", "WINDOW_BLUR", "FULLSCREEN_EXIT", "MULTI_TAB_DETECTED", "COPY_ATTEMPT", "PASTE_ATTEMPT"];

/** Daftar ujian peserta + status jendela waktu (Kompetisi Saya / Beranda). */
export async function listMyExams(userId: string, now = new Date()) {
  const openBefore = await getSetting("exam.open_before_minutes");
  const rows = await db.registrationSubject.findMany({
    where: { registration: { userId, status: "ACTIVE" } },
    include: {
      competitionSubject: { include: { subject: true, competition: { select: { name: true } } } },
      examSession: { select: { id: true, status: true, deadlineAt: true, submittedAt: true } },
    },
    orderBy: { competitionSubject: { windowStartAt: "asc" } },
  });
  return rows.map((r) => {
    const cs = r.competitionSubject;
    const lobbyAt = new Date(cs.windowStartAt.getTime() - openBefore * 60_000);
    const phase = r.examSession?.status && r.examSession.status !== "IN_PROGRESS"
      ? "DONE"
      : r.examSession
        ? "IN_PROGRESS"
        : now < lobbyAt
          ? "UPCOMING"
          : now < cs.windowStartAt
            ? "LOBBY" // tombol "Masuk ruang ujian" aktif, menunggu mulai
            : now <= cs.startCloseAt
              ? "OPEN"
              : "MISSED";
    return { registrationSubjectId: r.id, competitionSubject: cs, session: r.examSession, lobbyAt, phase };
  });
}

export const startSchema = z.object({
  registrationSubjectId: z.string().uuid(),
  clientId: z.string().min(8).max(100),
  clientMeta: z.object({ userAgent: z.string().max(300).optional(), screen: z.string().max(30).optional() }).optional(),
});

/** API-EXAM-03 Mulai ujian (idempoten). */
export async function startExam(actor: Actor, raw: unknown) {
  const input = startSchema.parse(raw);
  const rs = await db.registrationSubject.findUnique({
    where: { id: input.registrationSubjectId },
    include: { registration: true, competitionSubject: { include: { subject: { select: { name: true } } } }, examSession: true },
  });
  if (!rs || rs.registration.userId !== actor.id) throw notFound("Ujian");
  if (rs.registration.status !== "ACTIVE") throw invalidState("Pendaftaranmu belum aktif.");

  if (rs.examSession) {
    if (rs.examSession.status !== "IN_PROGRESS") throw invalidState("Ujian ini sudah selesai.");
    // Satu perangkat aktif (DEC-24): perangkat yang baru masuk mengambil alih.
    return db.examSession.update({ where: { id: rs.examSession.id }, data: { activeClientId: input.clientId } });
  }

  const cs = rs.competitionSubject;
  const now = new Date();
  if (cs.packageStatus !== "LOCKED") throw invalidState("Paket soal belum siap. Hubungi panitia.");
  if (now < cs.windowStartAt) throw new AppError("WINDOW_CLOSED", "Ujian belum dimulai.");
  if (now > cs.startCloseAt) throw new AppError("WINDOW_CLOSED", "Batas waktu untuk memulai ujian sudah lewat.");

  // Durasi mengikuti aturan mapel (120 menit; Penalaran Skolastik 90 menit), sama dengan yang ditampilkan peserta.
  // Durasi dari jadwal mapel (selisih mulai–selesai yang diatur admin), bukan dari nama mapel.
  const durationMinutes = rs.competitionSubject.durationMinutes;
  const deadline = new Date(Math.min(now.getTime() + durationMinutes * 60_000, cs.windowEndAt.getTime()));
  try {
    return await db.examSession.create({
      data: {
        registrationSubjectId: rs.id,
        competitionSubjectId: cs.id,
        userId: actor.id,
        startedAt: now,
        deadlineAt: deadline,
        activeClientId: input.clientId,
        clientMeta: input.clientMeta,
      },
    });
  } catch (err) {
    // Dua klik bersamaan: yang kalah cukup memakai sesi yang sudah dibuat.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return db.examSession.findUniqueOrThrow({ where: { registrationSubjectId: rs.id } });
    }
    throw err;
  }
}

async function ownSession(actor: Actor, sessionId: string) {
  const s = await db.examSession.findUnique({ where: { id: sessionId } });
  if (!s || s.userId !== actor.id) throw notFound("Sesi ujian");
  return s;
}

/** Lembar soal untuk peserta — tanpa kunci jawaban. */
export async function getExamPaper(actor: Actor, sessionId: string) {
  const s = await ownSession(actor, sessionId);
  const [cs, answers] = await Promise.all([
    db.competitionSubject.findUniqueOrThrow({
      where: { id: s.competitionSubjectId },
      include: {
        subject: true,
        packageQuestions: {
          orderBy: { questionNumber: "asc" },
          include: {
            question: {
              select: {
                content: true,
                mediaFileKeys: true,
                options: { orderBy: { sortOrder: "asc" }, select: { id: true, label: true, content: true, mediaFileKey: true } },
              },
            },
          },
        },
      },
    }),
    db.examAnswer.findMany({ where: { examSessionId: s.id }, select: { questionNumber: true, selectedOptionId: true, isFlagged: true, clientSeq: true } }),
  ]);
  return {
    session: { id: s.id, status: s.status, startedAt: s.startedAt, deadlineAt: s.deadlineAt, serverNow: new Date() },
    subject: cs.subject.name,
    questions: cs.packageQuestions.map((p) => ({
      number: p.questionNumber,
      content: p.question.content,
      media: p.question.mediaFileKeys,
      options: p.question.options,
    })),
    answers: answers.map((a) => ({ ...a, clientSeq: Number(a.clientSeq) })),
  };
}

export const answerSchema = z.object({
  clientId: z.string().min(8).max(100),
  questionNumber: z.number().int().min(1).max(200),
  selectedOptionId: z.string().uuid().nullable(),
  clientSeq: z.number().int().min(0),
  isFlagged: z.boolean().default(false),
});

async function assertWritable(s: { status: string; deadlineAt: Date; activeClientId: string | null }, clientId: string) {
  if (s.status !== "IN_PROGRESS") throw invalidState("Ujian sudah dikirim.");
  const grace = await getSetting("exam.grace_seconds");
  if (Date.now() > s.deadlineAt.getTime() + grace * 1000) throw new AppError("WINDOW_CLOSED", "Waktu ujian sudah habis.");
  if ((await getSetting("exam.single_active_session")) && s.activeClientId && s.activeClientId !== clientId) {
    throw new AppError("CONFLICT", "Ujian sedang dibuka di perangkat/tab lain.");
  }
}

/** API-EXAM-05 Simpan jawaban (autosave). Idempoten & tahan urutan acak. */
export async function saveAnswer(actor: Actor, sessionId: string, raw: unknown) {
  const input = answerSchema.parse(raw);
  const s = await ownSession(actor, sessionId);
  await assertWritable(s, input.clientId);

  const entry = await db.competitionSubjectQuestion.findUnique({
    where: { competitionSubjectId_questionNumber: { competitionSubjectId: s.competitionSubjectId, questionNumber: input.questionNumber } },
    select: { questionId: true, question: { select: { options: { select: { id: true } } } } },
  });
  if (!entry) throw new AppError("VALIDATION", "Nomor soal tidak ada.");
  if (input.selectedOptionId && !entry.question.options.some((o) => o.id === input.selectedOptionId)) {
    throw new AppError("VALIDATION", "Pilihan jawaban tidak valid."); // DV-10
  }

  // UPSERT bersyarat: hanya menimpa bila client_seq lebih baru (Database-Specification §11.1).
  const affected = await db.$executeRaw`
    INSERT INTO exam_answers (exam_session_id, question_number, question_id, selected_option_id, client_seq, is_flagged, answered_at)
    VALUES (${s.id}::uuid, ${input.questionNumber}, ${entry.questionId}::uuid, ${input.selectedOptionId}::uuid, ${input.clientSeq}, ${input.isFlagged}, now())
    ON CONFLICT (exam_session_id, question_number) DO UPDATE
      SET selected_option_id = EXCLUDED.selected_option_id,
          client_seq = EXCLUDED.client_seq,
          is_flagged = EXCLUDED.is_flagged,
          answered_at = now(),
          updated_count = exam_answers.updated_count + 1
      WHERE exam_answers.client_seq < EXCLUDED.client_seq`;
  return { saved: affected > 0, serverNow: new Date() };
}

export const eventsSchema = z.object({
  clientId: z.string().min(8).max(100),
  events: z
    .array(
      z.object({
        type: z.enum(["VISIBILITY_HIDDEN", "VISIBILITY_VISIBLE", "WINDOW_BLUR", "WINDOW_FOCUS", "FULLSCREEN_EXIT", "RECONNECT", "OFFLINE", "RESUME", "MULTI_TAB_DETECTED", "COPY_ATTEMPT", "PASTE_ATTEMPT"]),
        at: z.coerce.date().optional(),
        payload: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
      }),
    )
    .min(1),
});

/** API-EXAM-06 Log aktivitas (batch). Sanksi pelanggaran menunggu DEC-07: saat ini hanya dicatat. */
export async function logExamEvents(actor: Actor, sessionId: string, raw: unknown) {
  const input = eventsSchema.parse(raw);
  const max = await getSetting("exam.max_events_per_batch");
  const events = input.events.slice(0, max);
  const s = await ownSession(actor, sessionId);
  if (s.status !== "IN_PROGRESS") return { logged: 0 };
  const violations = events.filter((e) => VIOLATIONS.includes(e.type)).length;
  await db.$transaction([
    db.examEvent.createMany({
      data: events.map((e) => ({ examSessionId: s.id, eventType: e.type, clientOccurredAt: e.at, payload: e.payload })),
    }),
    db.examSession.update({
      where: { id: s.id },
      data: { lastHeartbeatAt: new Date(), ...(violations ? { violationCount: { increment: violations } } : {}) },
    }),
  ]);
  return { logged: events.length };
}

async function finalizeSubmission(sessionId: string, submitType: "MANUAL" | "AUTO" | "ADMIN", submittedAt: Date) {
  const res = await db.examSession.updateMany({
    where: { id: sessionId, status: "IN_PROGRESS" },
    data: { status: "SUBMITTED", submitType, submittedAt, rowVersion: { increment: 1 } },
  });
  if (!res.count) return false;
  const s = await db.examSession.findUniqueOrThrow({ where: { id: sessionId }, include: { competitionSubject: { include: { subject: true } } } });
  const points = await getSetting("loyalty.points_per_exam");
  await db.$transaction(async (tx) => {
    await notify(tx, s.userId, "EXAM_SUBMITTED", `Jawaban ${s.competitionSubject.subject.name} tersimpan. Hasil diumumkan oleh panitia.`);
    if (points > 0) {
      await awardPoints(tx, {
        userId: s.userId,
        delta: points,
        sourceType: "EXAM_COMPLETED",
        sourceRef: s.id,
        reason: `Menyelesaikan ujian ${s.competitionSubject.subject.name}`,
        idempotencyKey: `exam:${s.id}`,
      });
    }
  });
  await scoreSession(sessionId, { job: `submit:${submitType}` });
  return true;
}

/** API-EXAM-07 Kirim jawaban (oleh peserta). */
export async function submitExam(actor: Actor, sessionId: string, clientId: string) {
  const s = await ownSession(actor, sessionId);
  if (s.status !== "IN_PROGRESS") return { submitted: false, status: s.status };
  const grace = await getSetting("exam.grace_seconds");
  const now = new Date();
  if (now.getTime() > s.deadlineAt.getTime() + grace * 1000) {
    await finalizeSubmission(s.id, "AUTO", s.deadlineAt);
    return { submitted: true, status: "SUBMITTED" as const };
  }
  if ((await getSetting("exam.single_active_session")) && s.activeClientId && s.activeClientId !== clientId) {
    throw new AppError("CONFLICT", "Ujian sedang dibuka di perangkat/tab lain.");
  }
  // Tepat pada/setelah deadline server dihitung pengumpulan otomatis (waktu submit = deadline, UP-04).
  const onTime = now < s.deadlineAt;
  await finalizeSubmission(s.id, onTime ? "MANUAL" : "AUTO", onTime ? now : s.deadlineAt);
  return { submitted: true, status: "SUBMITTED" as const };
}

/** Job: kirim otomatis sesi yang melewati batas waktu. submitted_at = deadline (UP-04). */
export async function autoSubmitOverdue(now = new Date()) {
  const grace = await getSetting("exam.grace_seconds");
  const overdue = await db.examSession.findMany({
    where: { status: "IN_PROGRESS", deadlineAt: { lt: new Date(now.getTime() - grace * 1000) } },
    select: { id: true, deadlineAt: true },
    take: 1000,
  });
  let n = 0;
  for (const s of overdue) if (await finalizeSubmission(s.id, "AUTO", s.deadlineAt)) n++;
  return n;
}

function requireReason(reason: string) {
  if (reason.trim().length < SESSION_REASON_MIN) throw new AppError("VALIDATION", `Alasan minimal ${SESSION_REASON_MIN} karakter.`);
  return reason.trim();
}

/**
 * UI-ADM-06 Perpanjang waktu satu sesi (DEC-34), wajib alasan.
 * Batas: 1–60 menit per aksi, total 60 menit per sesi, dan deadline baru paling jauh
 * 60 menit setelah akhir jendela (deadline normal tidak pernah melewati windowEndAt).
 */
export async function extendSession(actor: Actor, sessionId: string, minutes: number, reason: string) {
  const why = requireReason(reason);
  const grace = await getSetting("exam.grace_seconds");
  return db.$transaction(async (tx) => {
    const s = await tx.examSession.findUnique({ where: { id: sessionId }, include: { competitionSubject: { select: { windowEndAt: true } } } });
    if (!s) throw notFound("Sesi ujian");
    const plan = planExtension(s, s.competitionSubject.windowEndAt, minutes, new Date(), grace);
    if (!plan.ok) throw new AppError(s.status === "IN_PROGRESS" ? "VALIDATION" : "INVALID_STATE", plan.message);
    const deadlineAt = plan.value;
    // Kondisi rowVersion mencegah dua perpanjangan bersamaan saling menimpa.
    const res = await tx.examSession.updateMany({
      where: { id: sessionId, status: "IN_PROGRESS", rowVersion: s.rowVersion },
      data: { deadlineAt, extendedMinutes: { increment: minutes }, rowVersion: { increment: 1 } },
    });
    if (!res.count) throw new AppError("CONFLICT", "Sesi baru saja berubah. Muat ulang lalu coba lagi.");
    await writeAudit(tx, {
      actor,
      action: "EXAM_SESSION.EXTEND",
      entityType: "exam_sessions",
      entityId: sessionId,
      before: { deadlineAt: s.deadlineAt, extendedMinutes: s.extendedMinutes },
      after: { deadlineAt, extendedMinutes: s.extendedMinutes + minutes, minutes },
      reason: why,
    });
    return { id: sessionId, deadlineAt, extendedMinutes: s.extendedMinutes + minutes };
  });
}

/**
 * Buka kunci perangkat: kosongkan activeClientId agar peserta bisa melanjutkan dari perangkat baru.
 * Jawaban & waktu tidak berubah. Perangkat yang pertama masuk lagi (startExam) menjadi perangkat aktif.
 */
export async function unlockSessionDevice(actor: Actor, sessionId: string, reason: string) {
  const why = requireReason(reason);
  return db.$transaction(async (tx) => {
    const s = await tx.examSession.findUnique({ where: { id: sessionId } });
    if (!s) throw notFound("Sesi ujian");
    if (s.status !== "IN_PROGRESS") throw invalidState("Sesi sudah selesai; tidak ada perangkat yang perlu dibuka.");
    if (!s.activeClientId) throw invalidState("Sesi ini tidak sedang terkunci ke perangkat mana pun.");
    await tx.examSession.update({ where: { id: sessionId }, data: { activeClientId: null, rowVersion: { increment: 1 } } });
    await writeAudit(tx, {
      actor,
      action: "EXAM_SESSION.UNLOCK",
      entityType: "exam_sessions",
      entityId: sessionId,
      before: { activeClientId: s.activeClientId, clientMeta: s.clientMeta },
      after: { activeClientId: null },
      reason: why,
    });
    return { id: sessionId, unlocked: true };
  });
}

/**
 * Reset penuh sesi (aturan di planReset): jawaban dihapus, waktu dimulai ulang sekarang,
 * perangkat dilepas. Baris sesi TIDAK dihapus (satu sesi per pendaftaran mapel; poin
 * loyalitas & log aktivitas tetap terkait); hasil penilaian lama ditandai tidak berlaku
 * (is_current=false) dan salinan jawaban lama disimpan di audit log.
 */
export async function resetSession(actor: Actor, sessionId: string, reason: string) {
  const why = requireReason(reason);
  return db.$transaction(async (tx) => {
    const s = await tx.examSession.findUnique({
      where: { id: sessionId },
      include: {
        competitionSubject: { select: { status: true, startCloseAt: true, windowEndAt: true, durationMinutes: true, packageStatus: true } },
        answers: { select: { questionNumber: true, selectedOptionId: true, isFlagged: true, answeredAt: true }, orderBy: { questionNumber: "asc" } },
        _count: { select: { rankings: true, results: true } },
      },
    });
    if (!s) throw notFound("Sesi ujian");
    const certificates = await tx.certificate.count({ where: { userId: s.userId, competitionSubjectId: s.competitionSubjectId } });
    const now = new Date();
    const plan = planReset(s, s.competitionSubject, { rankingResults: s._count.rankings, certificates }, now);
    if (!plan.ok) throw invalidState(plan.message);

    // Kunci baris sesi dulu (rowVersion) supaya autosave/submit yang bersamaan tidak lolos di tengah reset.
    const res = await tx.examSession.updateMany({
      where: { id: s.id, rowVersion: s.rowVersion },
      data: {
        status: "IN_PROGRESS",
        startedAt: now,
        deadlineAt: plan.value.deadlineAt,
        extendedMinutes: 0,
        submittedAt: null,
        submitType: null,
        activeClientId: null,
        lastHeartbeatAt: null,
        violationCount: 0,
        rowVersion: { increment: 1 },
      },
    });
    if (!res.count) throw new AppError("CONFLICT", "Sesi baru saja berubah. Muat ulang lalu coba lagi.");
    await tx.examAnswer.deleteMany({ where: { examSessionId: s.id } });
    await tx.examResult.updateMany({ where: { examSessionId: s.id, isCurrent: true }, data: { isCurrent: false } });
    await writeAudit(tx, {
      actor,
      action: "EXAM_SESSION.RESET",
      entityType: "exam_sessions",
      entityId: s.id,
      before: {
        status: s.status,
        startedAt: s.startedAt,
        deadlineAt: s.deadlineAt,
        extendedMinutes: s.extendedMinutes,
        submittedAt: s.submittedAt,
        submitType: s.submitType,
        violationCount: s.violationCount,
        activeClientId: s.activeClientId,
        results: s._count.results,
        answers: s.answers,
      },
      after: { status: "IN_PROGRESS", startedAt: now, deadlineAt: plan.value.deadlineAt, answers: 0 },
      reason: why,
    });
    return { id: s.id, status: "IN_PROGRESS" as const, deadlineAt: plan.value.deadlineAt, clearedAnswers: s.answers.length };
  });
}

/** UI-ADM-06 Kirim paksa oleh panitia (mis. peserta melanggar), wajib alasan. */
export async function forceSubmit(actor: Actor, sessionId: string, reason: string) {
  requireReason(reason);
  const ok = await finalizeSubmission(sessionId, "ADMIN", new Date());
  if (!ok) throw invalidState("Sesi sudah selesai.");
  await db.$transaction((tx) => writeAudit(tx, { actor, action: "EXAM.FORCE_SUBMIT", entityType: "exam_sessions", entityId: sessionId, reason }));
}

/** UI-ADM-06 Monitor langsung. "Terputus" = tidak ada heartbeat > 2× interval. */
export async function monitorCompetitionSubject(competitionSubjectId: string) {
  const heartbeat = await getSetting("exam.heartbeat_seconds");
  const staleBefore = new Date(Date.now() - heartbeat * 2000);
  const [registered, byStatus, disconnected, sessions] = await Promise.all([
    db.registrationSubject.count({ where: { competitionSubjectId, registration: { status: "ACTIVE" } } }),
    db.examSession.groupBy({ by: ["status"], where: { competitionSubjectId }, _count: { _all: true } }),
    db.examSession.count({ where: { competitionSubjectId, status: "IN_PROGRESS", OR: [{ lastHeartbeatAt: null }, { lastHeartbeatAt: { lt: staleBefore } }] } }),
    db.examSession.findMany({
      where: { competitionSubjectId },
      orderBy: [{ violationCount: "desc" }, { startedAt: "asc" }],
      take: 200,
      select: {
        id: true,
        status: true,
        startedAt: true,
        deadlineAt: true,
        submittedAt: true,
        lastHeartbeatAt: true,
        violationCount: true,
        extendedMinutes: true,
        registrationSubject: { select: { registration: { select: { fullNameSnapshot: true, schoolNameSnapshot: true } } } },
        _count: { select: { answers: true } },
      },
    }),
  ]);
  const count = Object.fromEntries(byStatus.map((b) => [b.status, b._count._all]));
  const started = Object.values(count).reduce((a, b) => a + b, 0);
  return { registered, notStarted: registered - started, count, disconnected, sessions };
}

/**
 * Data halaman ruang ujian untuk satu pendaftaran mapel. Hanya pemilik yang boleh melihat.
 * Fase dihitung dari jam SERVER. Soal TIDAK disertakan di sini (hanya setelah ujian dimulai).
 */
export async function getExamEntry(actor: Actor, registrationSubjectId: string, now = new Date()) {
  const rs = await db.registrationSubject.findUnique({
    where: { id: registrationSubjectId },
    include: {
      registration: { select: { userId: true, status: true } },
      competitionSubject: { include: { subject: { select: { name: true, educationLevel: { select: { name: true } } } }, competition: { select: { name: true } } } },
      examSession: { select: { id: true, status: true, deadlineAt: true, submittedAt: true } },
    },
  });
  if (!rs || rs.registration.userId !== actor.id || rs.registration.status !== "ACTIVE") return null;
  const cs = rs.competitionSubject;
  const session = rs.examSession;
  const phase: "UPCOMING" | "OPEN" | "IN_PROGRESS" | "DONE" | "MISSED" = session
    ? session.status === "IN_PROGRESS" ? "IN_PROGRESS" : "DONE"
    : now < cs.windowStartAt
      ? "UPCOMING"
      : now <= cs.startCloseAt
        ? "OPEN"
        : "MISSED";
  return {
    registrationSubjectId: rs.id,
    subject: cs.subject.name,
    level: cs.subject.educationLevel.name,
    eventName: cs.competition.name,
    windowStartAt: cs.windowStartAt.toISOString(),
    startCloseAt: cs.startCloseAt.toISOString(),
    windowEndAt: cs.windowEndAt.toISOString(),
    durationMinutes: cs.durationMinutes,
    packageReady: cs.packageStatus === "LOCKED",
    phase,
    session: session ? { id: session.id, status: session.status, deadlineAt: session.deadlineAt.toISOString() } : null,
    serverNow: now.toISOString(),
  };
}

/** Status sesi untuk polling: waktu server, deadline (ikut perpanjangan), dan status. */
export async function getSessionStatus(actor: Actor, sessionId: string) {
  const s = await ownSession(actor, sessionId);
  return {
    status: s.status,
    submitType: s.submitType,
    deadlineAt: s.deadlineAt.toISOString(),
    extendedMinutes: s.extendedMinutes,
    serverNow: new Date().toISOString(),
  };
}
