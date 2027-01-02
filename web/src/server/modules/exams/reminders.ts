import "server-only";
import { randomUUID } from "node:crypto";
import { absoluteUrl } from "@/lib/site-url";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError } from "@/server/lib/errors";
import { sendMail } from "@/server/lib/mailer";
import { reminderTemplateCode, tomorrowWibRange } from "./session-policy";

/**
 * Pengingat H-1: untuk setiap jadwal mapel yang ujiannya BESOK (tanggal WIB), kirim notifikasi
 * in-app + email ke semua peserta berpendaftaran ACTIVE yang terdaftar di mapel itu.
 *
 * Idempoten per (jadwal mapel, peserta): template_code = EXAM_REMINDER_H1:<competitionSubjectId>.
 * Peserta yang sudah punya notifikasi IN_APP dengan kode itu dilewati, jadi aman dipanggil
 * berulang (tombol admin maupun cron). Advisory lock per jadwal mapel mencegah dua run paralel
 * mengirim ganda.
 */

const LINK = "/kompetisi";
const EMAIL_CONCURRENCY = 5;
const BATCH = 1000;

const fmtDate = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
const fmtTime = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta" });
const hm = (d: Date) => fmtTime.format(d).replace(".", ":");

/** Peserta yang layak menerima: pendaftaran ACTIVE, akun peserta aktif, belum dianonimkan. */
const recipientWhere = (competitionSubjectId: string) => ({
  competitionSubjectId,
  registration: {
    status: "ACTIVE" as const,
    user: { role: "PARTICIPANT" as const, anonymizedAt: null, status: { notIn: ["DEACTIVATED" as const, "SUSPENDED" as const] } },
  },
});

async function tomorrowSubjects(now: Date) {
  const { start, end, date } = tomorrowWibRange(now);
  const subjects = await db.competitionSubject.findMany({
    where: {
      windowStartAt: { gte: start, lt: end },
      competition: { status: { notIn: ["DRAFT", "ARCHIVED"] } },
      // Try Out: cukup satu pengingat (subtes pertama).
      subject: { OR: [{ tryoutSubtest: null }, { tryoutSubtest: 1 }] },
    },
    orderBy: { windowStartAt: "asc" },
    select: {
      id: true,
      windowStartAt: true,
      startCloseAt: true,
      windowEndAt: true,
      durationMinutes: true,
      packageStatus: true,
      competition: { select: { name: true } },
      subject: { select: { name: true, educationLevel: { select: { name: true } } } },
    },
  });
  return { date, subjects };
}

type Subject = Awaited<ReturnType<typeof tomorrowSubjects>>["subjects"][number];

async function pendingUserIds(cs: Subject) {
  const [rows, sent] = await Promise.all([
    db.registrationSubject.findMany({ where: recipientWhere(cs.id), select: { registration: { select: { userId: true } } } }),
    db.notification.findMany({ where: { templateCode: reminderTemplateCode(cs.id), channel: "IN_APP" }, select: { userId: true } }),
  ]);
  const done = new Set(sent.map((n) => n.userId));
  const all = [...new Set(rows.map((r) => r.registration.userId))];
  return { total: all.length, pending: all.filter((id) => !done.has(id)) };
}

/** Pratinjau tanpa mengirim apa pun: jumlah penerima per jadwal mapel besok. */
export async function previewExamReminders(now = new Date()) {
  const { date, subjects } = await tomorrowSubjects(now);
  const items = [];
  for (const cs of subjects) {
    const { total, pending } = await pendingUserIds(cs);
    items.push({
      competitionSubjectId: cs.id,
      eventName: cs.competition.name,
      subjectName: cs.subject.name,
      levelName: cs.subject.educationLevel.name,
      windowStartAt: cs.windowStartAt.toISOString(),
      packageLocked: cs.packageStatus === "LOCKED",
      registered: total,
      alreadySent: total - pending.length,
      pending: pending.length,
    });
  }
  return { date, subjects: items, pending: items.reduce((n, i) => n + i.pending, 0), alreadySent: items.reduce((n, i) => n + i.alreadySent, 0) };
}

function message(cs: Subject, name: string) {
  const subject = `${cs.subject.name} (${cs.subject.educationLevel.name})`;
  const when = `${fmtDate.format(cs.windowStartAt)}, ${hm(cs.windowStartAt)}–${hm(cs.windowEndAt)} WIB`;
  const title = `Besok ujian ${cs.subject.name}`;
  const body = `Ujian ${subject} · ${cs.competition.name} dimulai ${when}. Masuk paling lambat ${hm(cs.startCloseAt)} WIB, durasi ${cs.durationMinutes} menit. Buka Kompetisi Saya untuk masuk ruang ujian.`;
  const url = absoluteUrl(LINK);
  const text = [
    `Halo ${name},`,
    "",
    `Ini pengingat bahwa ujian kamu berlangsung BESOK:`,
    "",
    `Event   : ${cs.competition.name}`,
    `Mapel   : ${subject}`,
    `Jadwal  : ${when}`,
    `Batas masuk ruang ujian: ${hm(cs.startCloseAt)} WIB`,
    `Durasi  : ${cs.durationMinutes} menit`,
    "",
    `Masuk ke ruang ujian lewat Kompetisi Saya: ${url}`,
    "",
    "Siapkan perangkat dengan baterai penuh dan koneksi internet stabil. Semoga sukses!",
    "",
    "Salam,",
    "Panitia Aksara Champion",
  ].join("\n");
  return { title, body, mail: { subject: `Pengingat: ujian ${cs.subject.name} besok (${fmtDate.format(cs.windowStartAt)})`, text } };
}

/** Kirim email dengan konkurensi terbatas; status baris EMAIL diperbarui sesuai hasil. */
async function deliverEmails(jobs: { notificationId: string; to: string; subject: string; text: string }[]) {
  let delivered = 0;
  let i = 0;
  const worker = async () => {
    while (i < jobs.length) {
      const job = jobs[i++];
      const { delivered: ok } = await sendMail({ to: job.to, subject: job.subject, text: job.text });
      if (ok) delivered++;
      await db.notification.update({
        where: { id: job.notificationId },
        data: ok ? { deliveryStatus: "SENT", sentAt: new Date() } : { deliveryStatus: "FAILED" },
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(EMAIL_CONCURRENCY, jobs.length) }, worker));
  return delivered;
}

/**
 * Kirim pengingat H-1. `actor` null = dipanggil cron. `expected` (opsional, dari tombol admin):
 * bila jumlah penerima berubah sejak pratinjau, batalkan agar admin melihat angka terbaru.
 */
export async function sendExamReminders(actor: Actor | null, opts: { now?: Date; expected?: number } = {}) {
  const now = opts.now ?? new Date();
  if (opts.expected !== undefined) {
    const preview = await previewExamReminders(now);
    if (preview.pending !== opts.expected) {
      throw new AppError("CONFLICT", `Jumlah penerima berubah (${opts.expected} → ${preview.pending}). Periksa pratinjau lalu kirim ulang.`);
    }
  }
  const { date, subjects } = await tomorrowSubjects(now);
  const perSubject: { competitionSubjectId: string; sent: number }[] = [];
  const emailJobs: { notificationId: string; to: string; subject: string; text: string }[] = [];

  for (const cs of subjects) {
    const code = reminderTemplateCode(cs.id);
    const created = await db.$transaction(
      async (tx) => {
        // Satu run per jadwal mapel pada satu waktu (lock dilepas saat transaksi selesai).
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${code}))`;
        const [rows, sent] = await Promise.all([
          tx.registrationSubject.findMany({
            where: recipientWhere(cs.id),
            select: { registration: { select: { user: { select: { id: true, name: true, email: true } } } } },
          }),
          tx.notification.findMany({ where: { templateCode: code, channel: "IN_APP" }, select: { userId: true } }),
        ]);
        const done = new Set(sent.map((n) => n.userId));
        const users = [...new Map(rows.map((r) => [r.registration.user.id, r.registration.user])).values()].filter((u) => !done.has(u.id));
        if (!users.length) return [];
        const sentAt = new Date();
        const out: { notificationId: string; to: string; subject: string; text: string }[] = [];
        const inApp = [];
        const email = [];
        for (const u of users) {
          const m = message(cs, u.name);
          const emailId = randomUUID();
          inApp.push({ userId: u.id, channel: "IN_APP" as const, templateCode: code, title: m.title, body: m.body, linkUrl: LINK, deliveryStatus: "SENT" as const, sentAt });
          email.push({ id: emailId, userId: u.id, channel: "EMAIL" as const, templateCode: code, title: m.mail.subject, body: m.body, linkUrl: LINK, deliveryStatus: "PENDING" as const });
          out.push({ notificationId: emailId, to: u.email, subject: m.mail.subject, text: m.mail.text });
        }
        for (let i = 0; i < users.length; i += BATCH) {
          await tx.notification.createMany({ data: inApp.slice(i, i + BATCH) });
          await tx.notification.createMany({ data: email.slice(i, i + BATCH) });
        }
        await writeAudit(tx, {
          actor,
          action: "EXAM.REMINDER_H1",
          entityType: "competition_subjects",
          entityId: cs.id,
          after: { date, recipients: users.length, trigger: actor ? "ADMIN" : "CRON" },
        });
        return out;
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
    perSubject.push({ competitionSubjectId: cs.id, sent: created.length });
    emailJobs.push(...created);
  }

  // Email dikirim setelah notifikasi tercatat; kegagalan email tidak membatalkan notifikasi in-app.
  const emailsDelivered = emailJobs.length ? await deliverEmails(emailJobs) : 0;
  return { date, subjects: perSubject, sent: emailJobs.length, emailsDelivered };
}
