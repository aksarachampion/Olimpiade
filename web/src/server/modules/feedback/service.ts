import "server-only";
import { z } from "zod";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { invalidState, notFound } from "@/server/lib/errors";

/**
 * Masukan (feedback) opsional peserta setelah mengumpulkan ujian — teks saja (rating ditiadakan atas permintaan klien;
 * kolom `rating` di tabel dibiarkan kosong).
 * Satu masukan per sesi ujian; mengirim lagi memperbarui isi sebelumnya.
 */
export const feedbackSchema = z.object({
  message: z.string().trim().min(1, "Tulis masukan terlebih dahulu.").max(2000, "Masukan maksimal 2.000 karakter"),
});

export async function saveExamFeedback(actor: Actor, sessionId: string, raw: unknown) {
  const input = feedbackSchema.parse(raw);
  const session = await db.examSession.findUnique({ where: { id: sessionId }, select: { id: true, userId: true, status: true, deadlineAt: true, competitionSubjectId: true } });
  if (!session || session.userId !== actor.id) throw notFound("Sesi ujian");
  // Waktu habis: sesi mungkin belum ditutup job otomatis, tetapi masukan tetap boleh dikirim.
  if (session.status === "IN_PROGRESS" && session.deadlineAt > new Date()) throw invalidState("Masukan bisa dikirim setelah ujian dikumpulkan.");
  const data = { message: input.message };
  return db.examFeedback.upsert({
    where: { examSessionId: session.id },
    create: { examSessionId: session.id, competitionSubjectId: session.competitionSubjectId, userId: actor.id, ...data },
    update: data,
    select: { id: true, message: true, updatedAt: true },
  });
}

/** Daftar masukan untuk admin (terbaru dulu), opsional per event. */
export async function listExamFeedback(competitionId?: string, take = 500) {
  const rows = await db.examFeedback.findMany({
    where: { message: { not: null }, ...(competitionId ? { examSession: { competitionSubject: { competitionId } } } : {}) },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      message: true,
      createdAt: true,
      examSession: {
        select: {
          competitionSubject: { select: { competition: { select: { id: true, name: true } }, subject: { select: { name: true, educationLevel: { select: { name: true } } } } } },
          registrationSubject: { select: { registration: { select: { fullNameSnapshot: true, schoolNameSnapshot: true, registrationType: true } } } },
        },
      },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    message: r.message ?? "",
    createdAt: r.createdAt.toISOString(),
    eventId: r.examSession.competitionSubject.competition.id,
    event: r.examSession.competitionSubject.competition.name,
    subject: `${r.examSession.competitionSubject.subject.name} · ${r.examSession.competitionSubject.subject.educationLevel.name}`,
    name: r.examSession.registrationSubject.registration.fullNameSnapshot,
    school: r.examSession.registrationSubject.registration.schoolNameSnapshot,
    registrationType: r.examSession.registrationSubject.registration.registrationType,
  }));
}
