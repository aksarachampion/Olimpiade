import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { generateTempPassword } from "@/lib/temp-password";
import { hashPassword } from "@/server/auth/password";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, notFound } from "@/server/lib/errors";

/** UI-ADM-02 Manajemen peserta (akun ber-role PARTICIPANT). */

export const participantListSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["PENDING_VERIFICATION", "ACTIVE", "SUSPENDED", "DEACTIVATED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export async function listParticipants(raw: unknown) {
  const f = participantListSchema.parse(raw);
  const base: Prisma.UserWhereInput = { role: "PARTICIPANT", anonymizedAt: null };
  const search: Prisma.UserWhereInput = f.q
    ? {
        OR: [
          { name: { contains: f.q, mode: "insensitive" } },
          { email: { contains: f.q, mode: "insensitive" } },
          { profile: { is: { fullName: { contains: f.q, mode: "insensitive" } } } },
          { profile: { is: { schoolName: { contains: f.q, mode: "insensitive" } } } },
          { profile: { is: { whatsappNumber: { contains: f.q } } } },
        ],
      }
    : {};
  const where: Prisma.UserWhereInput = { ...base, ...search, ...(f.status ? { status: f.status } : {}) };
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600_000);

  const [total, rows, byStatus, withoutRegistration, newThisWeek] = await db.$transaction([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        emailVerifiedAt: true,
        lastLoginAt: true,
        createdAt: true,
        profile: { select: { fullName: true, whatsappNumber: true, schoolName: true, grade: true, educationLevel: { select: { name: true } } } },
        registrations: {
          orderBy: { createdAt: "desc" },
          select: { id: true, status: true, registrationType: true, competition: { select: { name: true } } },
        },
      },
    }),
    db.user.groupBy({ by: ["status"], where: { ...base, ...search }, orderBy: { status: "asc" }, _count: { _all: true } }),
    db.user.count({ where: { ...base, registrations: { none: {} } } }),
    db.user.count({ where: { ...base, createdAt: { gte: weekAgo } } }),
  ]);

  const counts: Record<string, number> = {};
  for (const g of byStatus) counts[g.status] = (g._count as { _all: number })._all;
  return { total, page: f.page, pageSize: f.pageSize, rows, counts, withoutRegistration, newThisWeek };
}

export async function getParticipant(id: string) {
  const user = await db.user.findFirst({
    where: { id, role: "PARTICIPANT" },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      emailVerifiedAt: true,
      lastLoginAt: true,
      createdAt: true,
      anonymizedAt: true,
      profile: {
        select: {
          fullName: true,
      gender: true,
          address: true,
          whatsappNumber: true,
          schoolName: true,
          placeOfBirth: true,
          birthDate: true,
          grade: true,
          guardianName: true,
          educationLevel: { select: { name: true } },
        },
      },
      registrations: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          registrationType: true,
          submittedAt: true,
          activatedAt: true,
          reviewNote: true,
          createdAt: true,
          competition: { select: { name: true } },
          educationLevel: { select: { name: true } },
          subjects: { select: { id: true, competitionSubject: { select: { subject: { select: { name: true } } } } } },
          payments: {
            orderBy: { createdAt: "desc" },
            select: { id: true, reference: true, invoiceNumber: true, purpose: true, amount: true, status: true, createdAt: true, paidAt: true },
          },
        },
      },
      examSessions: {
        orderBy: { startedAt: "desc" },
        take: 50,
        select: {
          id: true,
          status: true,
          startedAt: true,
          submittedAt: true,
          competitionSubject: { select: { subject: { select: { name: true } } } },
        },
      },
      certificates: { orderBy: { createdAt: "desc" }, select: { id: true, certificateNumber: true, type: true, status: true, issuedAt: true } },
    },
  });
  if (!user) throw notFound("Peserta");
  const [balance, loyalty, statusLog] = await Promise.all([
    db.loyaltyTransaction.aggregate({ where: { userId: id }, _sum: { delta: true } }),
    db.loyaltyTransaction.findMany({ where: { userId: id }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, delta: true, reason: true, sourceType: true, createdAt: true } }),
    db.auditLog.findMany({
      where: { entityType: "users", entityId: id },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, action: true, afterData: true, reason: true, createdAt: true, actor: { select: { name: true } } },
    }),
  ]);
  return { user, points: balance._sum.delta ?? 0, loyalty, statusLog };
}

export const participantProfileEditSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  schoolName: z.string().trim().min(2).max(180),
  gender: z.enum(["MALE", "FEMALE"]),
  reason: z.string().trim().min(3).max(500),
});

export async function editWinnerProfile(actor: Actor, id: string, raw: unknown) {
  const input = participantProfileEditSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const beforeUser = await tx.user.findFirst({
      where: { id, role: "PARTICIPANT" },
      select: { id: true, profile: { select: { fullName: true, schoolName: true, gender: true } } },
    });
    if (!beforeUser) throw notFound("Peserta");
    const before = beforeUser.profile;
    if (!before) throw notFound("Profil peserta");
    await tx.participantProfile.update({
      where: { userId: id },
      data: { fullName: input.fullName, schoolName: input.schoolName, gender: input.gender },
    });
    await tx.user.update({ where: { id }, data: { name: input.fullName } });
    await writeAudit(tx, {
      actor,
      action: "PARTICIPANT.PROFILE_EDIT",
      entityType: "participant_profiles",
      entityId: id,
      before,
      after: { fullName: input.fullName, schoolName: input.schoolName, gender: input.gender },
      reason: input.reason,
    });
    return { fullName: input.fullName, schoolName: input.schoolName, gender: input.gender };
  });
}

export const participantStatusSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
  reason: z.string().trim().min(3, "Alasan minimal 3 karakter").max(500),
});

/** Ubah status akun peserta; selain ACTIVE, semua sesi login dicabut. Ber-audit. */
export async function setParticipantStatus(actor: Actor, id: string, raw: unknown) {
  const input = participantStatusSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const before = await tx.user.findFirst({ where: { id, role: "PARTICIPANT" }, select: { id: true, status: true } });
    if (!before) throw notFound("Peserta");
    if (before.status === input.status) throw new AppError("INVALID_STATE", "Status akun sudah sama.");
    const after = await tx.user.update({ where: { id }, data: { status: input.status }, select: { id: true, status: true } });
    let revokedSessions = 0;
    if (input.status !== "ACTIVE") {
      revokedSessions = (await tx.userSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })).count;
    }
    await writeAudit(tx, {
      actor,
      action: "USER.STATUS",
      entityType: "users",
      entityId: id,
      before: { status: before.status },
      after: { status: after.status, revokedSessions },
      reason: input.reason,
    });
    return { ...after, revokedSessions };
  });
}

export const participantPasswordResetSchema = z.object({
  reason: z.string().trim().min(5, "Alasan minimal 5 karakter").max(500),
});

/**
 * Reset password peserta oleh panitia (belum ada layanan email). Server membuat password
 * sementara, menyimpan hash-nya, mencabut semua sesi login peserta, dan membuka kunci login.
 * Password polos hanya dikembalikan sekali ke pemanggil dan TIDAK masuk audit log.
 * Hanya untuk akun ber-role PARTICIPANT; akun staf tidak bisa direset dari sini.
 */
export async function resetParticipantPassword(actor: Actor, id: string, raw: unknown) {
  const input = participantPasswordResetSchema.parse(raw);
  const target = await db.user.findFirst({ where: { id, role: "PARTICIPANT", anonymizedAt: null }, select: { id: true } });
  if (!target) throw notFound("Peserta");
  const temporaryPassword = generateTempPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  return db.$transaction(async (tx) => {
    // Cek ulang di dalam transaksi: peran bisa berubah di antara dua langkah.
    const updated = await tx.user.updateMany({
      where: { id, role: "PARTICIPANT", anonymizedAt: null },
      data: { passwordHash, failedLoginCount: 0, lockedUntil: null },
    });
    if (updated.count !== 1) throw notFound("Peserta");
    const revokedSessions = (await tx.userSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })).count;
    await writeAudit(tx, {
      actor,
      action: "USER.PASSWORD_RESET",
      entityType: "users",
      entityId: id,
      after: { revokedSessions, method: "ADMIN_TEMPORARY_PASSWORD" },
      reason: input.reason,
    });
    return { temporaryPassword, revokedSessions };
  });
}
