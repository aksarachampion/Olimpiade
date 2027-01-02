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
import { EXAM_EVENT_TYPES, isExamViolation, type ExamEventName } from "@/lib/exam-protection";
import { TRYOUT_SUBTESTS, shuffled } from "@/lib/tryout";

/**
 * M-09 Mesin ujian. Semua waktu memakai jam SERVER (WV-22), bukan jam browser.
 * - Satu sesi per mapel per peserta (UQ-22) → klik "Mulai" berulang aman.
 * - Jawaban di-UPSERT per nomor dengan client_seq (jawaban lama tidak menimpa yang baru).
 * - Kunci jawaban (is_correct) TIDAK PERNAH dikirim ke browser.
 */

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
  // Try Out: urut subtes tetap; subtes berikutnya baru tersedia setelah yang sebelumnya selesai.
  rows.sort((a, b) =>
    a.competitionSubject.windowStartAt.getTime() - b.competitionSubject.windowStartAt.getTime()
    || (a.competitionSubject.subject.tryoutSubtest ?? 0) - (b.competitionSubject.subject.tryoutSubtest ?? 0));
  const blocked = new Set<string>();
  const openTryout = new Set<string>();
  for (const r of rows) {
    if (r.competitionSubject.subject.tryoutSubtest === null) continue;
    if (openTryout.has(r.registrationId)) blocked.add(r.id);
    else if (!r.examSession || r.examSession.status === "IN_PROGRESS") openTryout.add(r.registrationId);
  }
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
              ? blocked.has(r.id) ? "UPCOMING" : "OPEN"
              : "MISSED";
    return { registrationSubjectId: r.id, competitionSubject: cs, session: r.examSession, lobbyAt, phase };
  });
}

export const startSchema = z.object({
  registrationSubjectId: z.string().uuid(),
  clientId: z.string().min(8).max(100),
  attemptId: z.string().uuid(),
});

async function recordBlockedClientStart(sessionId: string, attemptId: string) {
  await db.$transaction(async (tx) => {
    const inserted = await tx.examEvent.createMany({
      data: [{
        examSessionId: sessionId,
        eventType: "MULTI_TAB_DETECTED",
        dedupeKey: `start:${attemptId}`,
        payload: { source: "start" },
      }],
      skipDuplicates: true,
    });
    if (inserted.count) {
      await tx.examSession.update({
        where: { id: sessionId },
        data: { violationCount: { increment: 1 } },
      });
    }
  });
}

async function claimExistingSession(sessionId: string, clientId: string, attemptId: string) {
  const singleActive = await getSetting("exam.single_active_session");
  let session = await db.examSession.findUniqueOrThrow({ where: { id: sessionId } });
  if (session.status !== "IN_PROGRESS") throw invalidState("Ujian ini sudah selesai.");

  if (!singleActive || session.activeClientId === clientId) {
    const updated = await db.examSession.updateMany({
      where: { id: sessionId, status: "IN_PROGRESS", ...(singleActive ? { activeClientId: clientId } : {}) },
      data: { activeClientId: clientId, lastHeartbeatAt: new Date() },
    });
    if (updated.count) return db.examSession.findUniqueOrThrow({ where: { id: sessionId } });
    session = await db.examSession.findUniqueOrThrow({ where: { id: sessionId } });
  }

  if (singleActive && !session.activeClientId) {
    const claimed = await db.examSession.updateMany({
      where: { id: sessionId, status: "IN_PROGRESS", activeClientId: null },
      data: { activeClientId: clientId, lastHeartbeatAt: new Date() },
    });
    if (claimed.count) return db.examSession.findUniqueOrThrow({ where: { id: sessionId } });
    session = await db.examSession.findUniqueOrThrow({ where: { id: sessionId } });
  }

  if (session.status !== "IN_PROGRESS") throw invalidState("Ujian ini sudah selesai.");
  if (singleActive && session.activeClientId !== clientId) {
    await recordBlockedClientStart(sessionId, attemptId);
    throw new AppError("CONFLICT", "Sesi ujian sedang aktif di tab atau perangkat lain. Minta panitia membuka kunci perangkat jika perlu.");
  }
  return session;
}

/** API-EXAM-03 Mulai ujian (idempoten). */
export async function startExam(actor: Actor, raw: unknown) {
  const input = startSchema.parse(raw);
  const rs = await db.registrationSubject.findUnique({
    where: { id: input.registrationSubjectId },
    include: { registration: true, competitionSubject: { include: { subject: { select: { name: true, tryoutSubtest: true } } } }, examSession: true },
  });
  if (!rs || rs.registration.userId !== actor.id) throw notFound("Ujian");
  if (rs.registration.status !== "ACTIVE") throw invalidState("Pendaftaranmu belum aktif.");

  if (rs.examSession) {
    if (rs.examSession.status !== "IN_PROGRESS") throw invalidState("Ujian ini sudah selesai.");
    return claimExistingSession(rs.examSession.id, input.clientId, input.attemptId);
  }

  const cs = rs.competitionSubject;
  const subtest = rs.competitionSubject.subject.tryoutSubtest;
  if (subtest !== null) await requirePreviousSubtestsDone(rs.registrationId, subtest);
  const now = new Date();
  if (cs.packageStatus !== "LOCKED") throw invalidState("Paket soal belum siap. Hubungi panitia.");
  if (now < cs.windowStartAt) throw new AppError("WINDOW_CLOSED", "Ujian belum dimulai.");
  if (now > cs.startCloseAt) throw new AppError("WINDOW_CLOSED", "Batas waktu untuk memulai ujian sudah lewat.");

  // Durasi mengikuti aturan mapel (120 menit; Penalaran Skolastik 90 menit), sama dengan yang ditampilkan peserta.
  // Durasi dari jadwal mapel (selisih mulai–selesai yang diatur admin), bukan dari nama mapel.
  const durationSeconds = rs.competitionSubject.durationSeconds ?? rs.competitionSubject.durationMinutes * 60;
  const deadline = new Date(Math.min(now.getTime() + durationSeconds * 1000, cs.windowEndAt.getTime()));
  // Try Out: urutan soal diacak sekali per peserta dan disimpan di server, sehingga refresh tidak mengubahnya.
  const questionOrder = subtest === null
    ? []
    : shuffled((await db.competitionSubjectQuestion.findMany({ where: { competitionSubjectId: cs.id }, orderBy: { questionNumber: "asc" }, select: { questionNumber: true } })).map((q) => q.questionNumber));
  try {
    return await db.examSession.create({
      data: {
        registrationSubjectId: rs.id,
        competitionSubjectId: cs.id,
        userId: actor.id,
        startedAt: now,
        deadlineAt: deadline,
        activeClientId: input.clientId,
        lastHeartbeatAt: now,
        questionOrder,
      },
    });
  } catch (err) {
    // Dua klik bersamaan: yang kalah hanya boleh memakai sesi dari klien yang memenangi kunci.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const existing = await db.examSession.findUniqueOrThrow({ where: { registrationSubjectId: rs.id } });
      return claimExistingSession(existing.id, input.clientId, input.attemptId);
    }
    throw err;
  }
}

/** Semua subtes sebelum `subtest` harus sudah dikumpulkan; yang waktunya habis dikirim otomatis dulu. */
async function requirePreviousSubtestsDone(registrationId: string, subtest: number) {
  const siblings = await db.registrationSubject.findMany({
    where: { registrationId, competitionSubject: { subject: { tryoutSubtest: { lt: subtest } } } },
    select: { examSession: { select: { id: true, status: true, deadlineAt: true } } },
  });
  const grace = await getSetting("exam.grace_seconds");
  let done = 0;
  for (const { examSession } of siblings) {
    if (!examSession) continue;
    if (examSession.status === "IN_PROGRESS") {
      if (Date.now() <= examSession.deadlineAt.getTime() + grace * 1000) continue;
      await finalizeSubmission(examSession.id, "AUTO", examSession.deadlineAt);
    }
    done++;
  }
  if (done < subtest - 1) throw invalidState("Selesaikan subtes sebelumnya terlebih dahulu. Urutan subtes Try Out tidak bisa diubah.");
}

/** Posisi tampil (1..N) → question_number paket. Tanpa pengacakan, keduanya sama. */
const canonicalNumber = (order: number[], position: number) => (order.length ? order[position - 1] : position);

async function ownSession(actor: Actor, sessionId: string) {
  const s = await db.examSession.findUnique({ where: { id: sessionId } });
  if (!s || s.userId !== actor.id) throw notFound("Sesi ujian");
  return s;
}

/** Lembar soal untuk peserta — tanpa kunci jawaban. */
export async function getExamPaper(actor: Actor, sessionId: string, clientId: string) {
  const s = await ownSession(actor, sessionId);
  if (s.status !== "IN_PROGRESS") throw invalidState("Ujian ini sudah selesai.");
  await assertActiveClient(s, clientId);
  const [cs, answers] = await Promise.all([
    db.competitionSubject.findUniqueOrThrow({
      where: { id: s.competitionSubjectId },
      include: {
        subject: true,
        competition: { select: { scoringMethod: true } },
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
  const byNumber = new Map(cs.packageQuestions.map((p) => [p.questionNumber, p]));
  const order = s.questionOrder.length ? s.questionOrder : cs.packageQuestions.map((p) => p.questionNumber);
  const position = new Map(order.map((number, i) => [number, i + 1]));
  return {
    session: { id: s.id, status: s.status, startedAt: s.startedAt, deadlineAt: s.deadlineAt, serverNow: new Date() },
    subject: cs.subject.name,
    /** Event IRT: klien melaporkan soal yang sudah ditampilkan. */
    trackShown: cs.competition.scoringMethod === "IRT_2PL",
    questions: order.map((number, i) => {
      const p = byNumber.get(number)!;
      return {
        number: s.questionOrder.length ? i + 1 : number,
        content: p.question.content,
        media: p.question.mediaFileKeys,
        options: p.question.options,
      };
    }),
    answers: answers.map((a) => ({ ...a, questionNumber: s.questionOrder.length ? position.get(a.questionNumber)! : a.questionNumber, clientSeq: Number(a.clientSeq) })),
  };
}

export const shownSchema = z.object({
  clientId: z.string().min(8).max(100),
  numbers: z.array(z.number().int().min(1).max(200)).min(1).max(200),
});

/** Catat soal yang sudah ditampilkan (event IRT) untuk membedakan "tidak ditampilkan" dari "tidak dijawab". */
export async function markShown(actor: Actor, sessionId: string, raw: unknown) {
  const input = shownSchema.parse(raw);
  const s = await ownSession(actor, sessionId);
  await assertWritable(s, input.clientId);
  const numbers = [...new Set(input.numbers.map((n) => canonicalNumber(s.questionOrder, n)).filter((n): n is number => n !== undefined))];
  if (numbers.length) {
    await db.$executeRaw`
      UPDATE exam_sessions
      SET shown_numbers = ARRAY(SELECT DISTINCT unnest(shown_numbers || ${numbers}::int[]) ORDER BY 1)
      WHERE id = ${s.id}::uuid AND status = 'IN_PROGRESS'`;
  }
  return { ok: true };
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
  await assertActiveClient(s, clientId);
  return { grace, singleActive: await getSetting("exam.single_active_session") };
}

async function assertActiveClient(s: { id?: string; status: string; activeClientId: string | null }, clientId: string) {
  if ((await getSetting("exam.single_active_session")) && s.activeClientId !== clientId) {
    throw new AppError("CONFLICT", "Ujian sedang dibuka di perangkat/tab lain.");
  }
}

/** API-EXAM-05 Simpan jawaban (autosave). Idempoten & tahan urutan acak. */
export async function saveAnswer(actor: Actor, sessionId: string, raw: unknown) {
  const input = answerSchema.parse(raw);
  const s = await ownSession(actor, sessionId);
  const writable = await assertWritable(s, input.clientId);

  const questionNumber = canonicalNumber(s.questionOrder, input.questionNumber);
  if (questionNumber === undefined) throw new AppError("VALIDATION", "Nomor soal tidak ada.");
  const entry = await db.competitionSubjectQuestion.findUnique({
    where: { competitionSubjectId_questionNumber: { competitionSubjectId: s.competitionSubjectId, questionNumber } },
    select: { questionId: true, question: { select: { options: { select: { id: true } } } } },
  });
  if (!entry) throw new AppError("VALIDATION", "Nomor soal tidak ada.");
  if (input.selectedOptionId && !entry.question.options.some((o) => o.id === input.selectedOptionId)) {
    throw new AppError("VALIDATION", "Pilihan jawaban tidak valid."); // DV-10
  }

  // UPSERT bersyarat: hanya menimpa bila client_seq lebih baru (Database-Specification §11.1).
  const affected = await db.$transaction(async (tx) => {
    const touched = await tx.examSession.updateMany({
      where: {
        id: s.id,
        status: "IN_PROGRESS",
        deadlineAt: { gte: new Date(Date.now() - writable.grace * 1000) },
        ...(writable.singleActive ? { activeClientId: input.clientId } : {}),
      },
      data: { lastHeartbeatAt: new Date() },
    });
    if (!touched.count) throw new AppError("CONFLICT", "Sesi ujian berubah. Muat ulang halaman sebelum melanjutkan.");
    return tx.$executeRaw`
      INSERT INTO exam_answers (exam_session_id, question_number, question_id, selected_option_id, client_seq, is_flagged, answered_at)
      VALUES (${s.id}::uuid, ${questionNumber}, ${entry.questionId}::uuid, ${input.selectedOptionId}::uuid, ${input.clientSeq}, ${input.isFlagged}, now())
      ON CONFLICT (exam_session_id, question_number) DO UPDATE
        SET selected_option_id = EXCLUDED.selected_option_id,
            client_seq = EXCLUDED.client_seq,
            is_flagged = EXCLUDED.is_flagged,
            answered_at = now(),
            updated_count = exam_answers.updated_count + 1
        WHERE exam_answers.client_seq < EXCLUDED.client_seq`;
  });
  return { saved: affected > 0, serverNow: new Date() };
}

export const eventsSchema = z.object({
  clientId: z.string().min(8).max(100),
  events: z
    .array(
      z.object({
        eventId: z.string().uuid(),
        type: z.enum(EXAM_EVENT_TYPES),
        at: z.coerce.date().optional(),
        payload: z.record(z.string().max(40), z.union([z.string().max(100), z.number().finite(), z.boolean()])).refine((value) => Object.keys(value).length <= 8).optional(),
      }),
    )
    .min(1)
    .max(100),
});

/** API-EXAM-06 Log aktivitas (batch) dengan deduplikasi retry. Tidak ada diskualifikasi otomatis. */
export async function logExamEvents(actor: Actor, sessionId: string, raw: unknown) {
  const input = eventsSchema.parse(raw);
  const max = await getSetting("exam.max_events_per_batch");
  const events = input.events.slice(0, max);
  const s = await ownSession(actor, sessionId);
  if (s.status !== "IN_PROGRESS") {
    const reviewThreshold = await getSetting("exam.violation_review_threshold");
    return {
      logged: 0,
      newViolations: 0,
      violationCount: s.violationCount,
      processedEventIds: events.map((event) => event.eventId),
      reviewRequired: s.violationCount >= reviewThreshold,
      reviewThreshold,
    };
  }
  await assertActiveClient(s, input.clientId);
  const singleActive = await getSetting("exam.single_active_session");
  const grouped = new Map<ExamEventName, typeof events>();
  for (const event of events) grouped.set(event.type, [...(grouped.get(event.type) ?? []), event]);
  const result = await db.$transaction(async (tx) => {
    const touched = await tx.examSession.updateMany({
      where: { id: s.id, status: "IN_PROGRESS", ...(singleActive ? { activeClientId: input.clientId } : {}) },
      data: { lastHeartbeatAt: new Date() },
    });
    if (!touched.count) throw new AppError("CONFLICT", "Sesi ujian tidak lagi aktif pada perangkat ini.");
    let logged = 0;
    let newViolations = 0;
    for (const [type, group] of grouped) {
      const inserted = await tx.examEvent.createMany({
        data: group.map((event) => ({
          examSessionId: s.id,
          eventType: type as ExamEventType,
          dedupeKey: `client:${event.eventId}`,
          clientOccurredAt: event.at,
          payload: event.payload,
        })),
        skipDuplicates: true,
      });
      logged += inserted.count;
      if (isExamViolation(type)) newViolations += inserted.count;
    }
    const updated = await tx.examSession.update({
      where: { id: s.id },
      data: newViolations ? { violationCount: { increment: newViolations } } : {},
      select: { violationCount: true },
    });
    return { logged, newViolations, violationCount: updated.violationCount };
  });
  const threshold = await getSetting("exam.violation_review_threshold");
  return {
    ...result,
    processedEventIds: events.map((event) => event.eventId),
    reviewRequired: result.violationCount >= threshold,
    reviewThreshold: threshold,
  };
}

async function finalizeSubmission(sessionId: string, submitType: "MANUAL" | "AUTO" | "ADMIN", submittedAt: Date) {
  const res = await db.examSession.updateMany({
    where: { id: sessionId, status: "IN_PROGRESS" },
    data: { status: "SUBMITTED", submitType, submittedAt, rowVersion: { increment: 1 } },
  });
  if (!res.count) return false;
  const s = await db.examSession.findUniqueOrThrow({
    where: { id: sessionId },
    include: { competitionSubject: { include: { subject: true, competition: { select: { name: true } } } }, registrationSubject: { select: { registrationId: true } } },
  });
  // Try Out dihitung sebagai satu ujian: notifikasi setelah subtes terakhir, poin loyalti sekali per event.
  const subtest = s.competitionSubject.subject.tryoutSubtest;
  const label = subtest === null ? s.competitionSubject.subject.name : s.competitionSubject.competition.name;
  const points = await getSetting("loyalty.points_per_exam");
  await db.$transaction(async (tx) => {
    if (subtest === null || subtest === TRYOUT_SUBTESTS.length) {
      await notify(tx, s.userId, "EXAM_SUBMITTED", `Jawaban ${label} tersimpan. Hasil diumumkan oleh panitia.`);
    }
    if (points > 0) {
      await awardPoints(tx, {
        userId: s.userId,
        delta: points,
        sourceType: "EXAM_COMPLETED",
        sourceRef: s.id,
        reason: `Menyelesaikan ujian ${label}`,
        idempotencyKey: subtest === null ? `exam:${s.id}` : `exam:tryout:${s.registrationSubject.registrationId}`,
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
  await assertActiveClient(s, clientId);
  const grace = await getSetting("exam.grace_seconds");
  const now = new Date();
  if (now.getTime() > s.deadlineAt.getTime() + grace * 1000) {
    await finalizeSubmission(s.id, "AUTO", s.deadlineAt);
    return { submitted: true, status: "SUBMITTED" as const };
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
        competitionSubject: { select: { status: true, startCloseAt: true, windowEndAt: true, durationMinutes: true, durationSeconds: true, packageStatus: true } },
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
        shownNumbers: [],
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
      competitionSubject: { include: { subject: { select: { name: true, tryoutSubtest: true, educationLevel: { select: { name: true } } } }, competition: { select: { name: true } } } },
      examSession: { select: { id: true, status: true, deadlineAt: true, submittedAt: true } },
    },
  });
  if (!rs || rs.registration.userId !== actor.id || rs.registration.status !== "ACTIVE") return null;
  const cs = rs.competitionSubject;
  const session = rs.examSession;
  const subtest = cs.subject.tryoutSubtest;
  // Try Out: tautan ke subtes berikutnya (atau subtes yang harus dikerjakan lebih dulu).
  let tryout: { order: number; total: number; nextHref: string | null; currentHref: string | null } | null = null;
  if (subtest !== null) {
    const siblings = await db.registrationSubject.findMany({
      where: { registrationId: rs.registrationId },
      select: { id: true, examSession: { select: { status: true } }, competitionSubject: { select: { subject: { select: { tryoutSubtest: true } } } } },
    });
    siblings.sort((a, b) => (a.competitionSubject.subject.tryoutSubtest ?? 0) - (b.competitionSubject.subject.tryoutSubtest ?? 0));
    const next = siblings.find((x) => (x.competitionSubject.subject.tryoutSubtest ?? 0) > subtest);
    const pending = siblings.find((x) => !x.examSession || x.examSession.status === "IN_PROGRESS");
    tryout = {
      order: subtest,
      total: TRYOUT_SUBTESTS.length,
      nextHref: next ? `/ujian/${next.id}` : null,
      currentHref: pending && pending.id !== rs.id && (pending.competitionSubject.subject.tryoutSubtest ?? 0) < subtest ? `/ujian/${pending.id}` : null,
    };
  }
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
    tryout,
    phase,
    session: session ? { id: session.id, status: session.status, deadlineAt: session.deadlineAt.toISOString() } : null,
    serverNow: now.toISOString(),
  };
}

/** Status sesi untuk polling: waktu server, deadline (ikut perpanjangan), dan status. */
export async function getSessionStatus(actor: Actor, sessionId: string, clientId: string) {
  const s = await ownSession(actor, sessionId);
  if (s.status === "IN_PROGRESS") {
    await assertActiveClient(s, clientId);
    const singleActive = await getSetting("exam.single_active_session");
    const touched = await db.examSession.updateMany({
      where: { id: sessionId, status: "IN_PROGRESS", ...(singleActive ? { activeClientId: clientId } : {}) },
      data: { lastHeartbeatAt: new Date() },
    });
    if (!touched.count) throw new AppError("CONFLICT", "Sesi ujian tidak lagi aktif pada perangkat ini.");
  }
  return {
    status: s.status,
    submitType: s.submitType,
    deadlineAt: s.deadlineAt.toISOString(),
    extendedMinutes: s.extendedMinutes,
    serverNow: new Date().toISOString(),
  };
}
