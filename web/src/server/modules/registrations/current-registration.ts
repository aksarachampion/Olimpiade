import "server-only";
import { db } from "@/server/db";

/**
 * Pendaftaran peserta yang sedang "berjalan" untuk Beranda & Kompetisi Saya:
 * utamakan event yang belum selesai, lalu yang berstatus ACTIVE, lalu yang terbaru.
 * null = peserta belum terdaftar di event mana pun.
 */
export async function getCurrentRegistration(userId: string, now = new Date()) {
  const rows = await db.registration.findMany({
    where: { userId, status: { not: "CANCELLED" } },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: {
      competition: {
        select: { id: true, name: true, eventEndAt: true, resultAnnounceAt: true, maxSubjectsFree: true, maxSubjectsVip: true },
      },
      educationLevel: { select: { name: true } },
      subjects: {
        orderBy: { competitionSubject: { windowStartAt: "asc" } },
        include: { competitionSubject: { include: { subject: { select: { code: true, name: true } } } } },
      },
      payments: { select: { amount: true, status: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (rows.length === 0) return null;
  const running = rows.filter((r) => !r.competition.eventEndAt || r.competition.eventEndAt > now);
  const pool = running.length ? running : rows;
  const current = pool.find((r) => r.status === "ACTIVE") ?? pool[0]!;

  const paid = current.payments.filter((p) => p.status === "PAID").reduce((sum, p) => sum + Number(p.amount), 0);
  const pending = current.payments.filter((p) => ["PENDING", "PROCESSING", "PENDING_VERIFICATION"].includes(p.status));
  return {
    ...current,
    maxSubjects: current.registrationType === "VIP" ? current.competition.maxSubjectsVip : current.competition.maxSubjectsFree,
    paidAmount: paid,
    pendingCount: pending.length,
    pendingAmount: pending.reduce((sum, p) => sum + Number(p.amount), 0),
    /** Tagihan yang buktinya sudah dikirim dan sedang diperiksa panitia (bukan "belum dibayar"). */
    verifyingCount: pending.filter((p) => p.status === "PENDING_VERIFICATION").length,
    verifyingAmount: pending.filter((p) => p.status === "PENDING_VERIFICATION").reduce((sum, p) => sum + Number(p.amount), 0),
  };
}

export type CurrentRegistration = NonNullable<Awaited<ReturnType<typeof getCurrentRegistration>>>;

export const registrationStatusLabel: Record<CurrentRegistration["status"], string> = {
  DRAFT: "Draf",
  AWAITING_PAYMENT: "Menunggu pembayaran",
  PENDING_REVIEW: "Ditinjau panitia",
  ACTIVE: "Aktif",
  REJECTED: "Perlu diperbaiki",
  CANCELLED: "Dibatalkan",
};

/** Label status untuk peserta: "menunggu pembayaran" diganti bila buktinya sudah dikirim. */
export function registrationStatusText(registration: Pick<CurrentRegistration, "status" | "verifyingCount">) {
  if (registration.status === "AWAITING_PAYMENT" && registration.verifyingCount > 0) return "Pembayaran diverifikasi";
  return registrationStatusLabel[registration.status];
}

export const registrationTypeLabel = { VIP: "VIP", FREE: "Gratis" } as const;
