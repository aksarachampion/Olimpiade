import "server-only";
import { z } from "zod";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { eligiblePrizeTier } from "@/lib/leaderboard-prize";

export const leaderboardConfigSchema = z.object({
  name: z.string().trim().min(3).max(150),
  description: z.string().trim().max(5000).optional(),
  rankingMode: z.enum(["SCORE", "LOYALTY"]),
  participantCategory: z.enum(["ALL", "VIP", "FREE"]),
  competitionId: z.string().uuid().optional().nullable(),
  educationLevelId: z.string().uuid().optional().nullable(),
  subjectId: z.string().uuid().optional().nullable(),
  columns: z.array(z.enum(["NAME", "SCHOOL", "GENDER", "LOYALTY_POINTS", "SCORE_POINTS", "VIP_STATUS", "FREE_STATUS"])).max(7),
  columnOrder: z.array(z.string()).max(7).optional(),
  rankOrder: z.enum(["ASC", "DESC"]).default("DESC"),
  minLoyaltyPoints: z.number().int().min(0).default(0),
  minScorePoints: z.number().int().min(0).default(0),
});

export async function listLeaderboardConfigs(actor?: Actor) {
  return db.leaderboardConfig.findMany({
    where: actor ? {} : { status: "PUBLISHED" },
    orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
    include: {
      competition: { select: { id: true, name: true } },
      educationLevel: { select: { id: true, code: true, name: true } },
      subject: { select: { id: true, name: true } },
    },
  });
}

export async function saveLeaderboardConfig(actor: Actor, raw: unknown, id?: string) {
  const data = leaderboardConfigSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const before = id ? await tx.leaderboardConfig.findUnique({ where: { id } }) : null;
    if (id && !before) throw notFound("Leaderboard");
    const columnOrder = data.columnOrder?.length
      ? data.columnOrder.filter((column) => data.columns.includes(column as never))
      : data.columns;
    const row = id
      ? await tx.leaderboardConfig.update({ where: { id }, data: { ...data, columnOrder, updatedById: actor.id } })
      : await tx.leaderboardConfig.create({ data: { ...data, columnOrder, createdById: actor.id, updatedById: actor.id } });
    await writeAudit(tx, { actor, action: id ? "LEADERBOARD.UPDATE" : "LEADERBOARD.CREATE", entityType: "leaderboard_configs", entityId: row.id, before, after: row });
    return row;
  });
}

export async function publishLeaderboardConfig(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const before = await tx.leaderboardConfig.findUnique({ where: { id } });
    if (!before) throw notFound("Leaderboard");
    if (before.status === "PUBLISHED") return before;
    await tx.leaderboardConfig.updateMany({
      where: { status: "PUBLISHED", competitionId: before.competitionId, educationLevelId: before.educationLevelId, subjectId: before.subjectId },
      data: { status: "SUPERSEDED" },
    });
    const row = await tx.leaderboardConfig.update({
      where: { id },
      data: { status: "PUBLISHED", publishedAt: new Date(), updatedById: actor.id },
    });
    await writeAudit(tx, { actor, action: "LEADERBOARD.PUBLISH", entityType: "leaderboard_configs", entityId: id, before, after: row });
    return row;
  });
}

export async function changeLeaderboardStatus(actor: Actor, id: string, status: "DRAFT" | "PUBLISHED" | "INACTIVE") {
  if (status === "PUBLISHED") return publishLeaderboardConfig(actor, id);
  return db.$transaction(async (tx) => {
    const before = await tx.leaderboardConfig.findUnique({ where: { id } });
    if (!before) throw notFound("Leaderboard");
    const row = await tx.leaderboardConfig.update({ where: { id }, data: { status, updatedById: actor.id } });
    await writeAudit(tx, { actor, action: "LEADERBOARD.STATUS", entityType: "leaderboard_configs", entityId: id, before, after: row });
    return row;
  });
}

/**
 * Hapus konfigurasi leaderboard buatan admin. Leaderboard otomatis per mapel (dari ranking yang dipublikasikan)
 * bukan konfigurasi dan tidak ikut terhapus — halaman peserta kembali memakai tampilan bawaan.
 */
export async function deleteLeaderboardConfig(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const before = await tx.leaderboardConfig.findUnique({ where: { id } });
    if (!before) throw notFound("Leaderboard");
    await tx.leaderboardConfig.delete({ where: { id } });
    await writeAudit(tx, { actor, action: "LEADERBOARD.DELETE", entityType: "leaderboard_configs", entityId: id, before });
    return { id };
  });
}

/** Hapus hadiah utama yang belum punya pemenang. */
export async function deleteLeaderboardPrize(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const before = await tx.leaderboardPrize.findUnique({ where: { id } });
    if (!before) throw notFound("Hadiah");
    if (before.winnerUserId) throw invalidState("Hadiah yang sudah punya pemenang tidak bisa dihapus. Nonaktifkan saja.");
    await tx.leaderboardPrize.delete({ where: { id } });
    await writeAudit(tx, { actor, action: "LEADERBOARD_PRIZE.DELETE", entityType: "leaderboard_prizes", entityId: id, before });
    return { id };
  });
}

export const prizeSchema = z.object({
  name: z.string().trim().min(3).max(150),
  description: z.string().trim().max(5000).optional(),
  imageKey: z.string().trim().max(500).optional().nullable(),
  tier: z.number().int().min(1).max(3),
  minimumParticipants: z.number().int().min(1).max(100000),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  competitionId: z.string().uuid().optional().nullable(),
  educationLevelId: z.string().uuid().optional().nullable(),
  subjectId: z.string().uuid().optional().nullable(),
});

export async function listLeaderboardPrizes() {
  return db.leaderboardPrize.findMany({
    orderBy: [{ tier: "asc" }, { minimumParticipants: "desc" }],
    include: {
      competition: { select: { id: true, name: true } },
      educationLevel: { select: { id: true, code: true, name: true } },
      subject: { select: { id: true, name: true } },
      winnerUser: { select: { id: true, name: true, profile: { select: { fullName: true, schoolName: true, gender: true } } } },
    },
  });
}

export async function saveLeaderboardPrize(actor: Actor, raw: unknown, id?: string) {
  const data = prizeSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const before = id ? await tx.leaderboardPrize.findUnique({ where: { id } }) : null;
    if (id && !before) throw notFound("Hadiah");
    const row = id
      ? await tx.leaderboardPrize.update({ where: { id }, data: { ...data, updatedById: actor.id } })
      : await tx.leaderboardPrize.create({ data: { ...data, createdById: actor.id, updatedById: actor.id } });
    await writeAudit(tx, { actor, action: id ? "LEADERBOARD_PRIZE.UPDATE" : "LEADERBOARD_PRIZE.CREATE", entityType: "leaderboard_prizes", entityId: row.id, before, after: row });
    return row;
  });
}

export async function prizeParticipantCount(prize: { competitionId: string | null; educationLevelId: string | null; subjectId: string | null }) {
  if (!prize.competitionId || !prize.educationLevelId || !prize.subjectId) return { total: 0, vip: 0, free: 0 };
  const [total, vip, free] = await Promise.all([
    db.registration.count({ where: { competitionId: prize.competitionId, status: "ACTIVE", educationLevelId: prize.educationLevelId, subjects: { some: { competitionSubject: { subjectId: prize.subjectId } } } } }),
    db.registration.count({ where: { competitionId: prize.competitionId, status: "ACTIVE", registrationType: "VIP", educationLevelId: prize.educationLevelId, subjects: { some: { competitionSubject: { subjectId: prize.subjectId } } } } }),
    db.registration.count({ where: { competitionId: prize.competitionId, status: "ACTIVE", registrationType: "FREE", educationLevelId: prize.educationLevelId, subjects: { some: { competitionSubject: { subjectId: prize.subjectId } } } } }),
  ]);
  return { total, vip, free };
}

export async function getPrizeEligibility() {
  const prizes = await listLeaderboardPrizes();
  const rows = [];
  for (const prize of prizes) {
    const counts = await prizeParticipantCount(prize);
    rows.push({
      ...prize,
      counts,
      eligible: prize.status === "ACTIVE" && counts.vip >= prize.minimumParticipants,
      eligibleTier: eligiblePrizeTier(counts.vip)?.tier ?? null,
      statusLabel: prize.status !== "ACTIVE" ? "Nonaktif" : counts.vip >= prize.minimumParticipants ? "Syarat terpenuhi" : "Belum memenuhi target",
    });
  }
  return rows;
}

export async function assignPrizeWinner(actor: Actor, prizeId: string, userId: string, note?: string) {
  return db.$transaction(async (tx) => {
    const prize = await tx.leaderboardPrize.findUnique({ where: { id: prizeId } });
    if (!prize) throw notFound("Hadiah");
    if (prize.status !== "ACTIVE") throw invalidState("Hadiah utama tidak aktif.");
    const counts = await prizeParticipantCount(prize);
    if (counts.vip < prize.minimumParticipants) throw invalidState("Jumlah peserta VIP belum memenuhi syarat hadiah.");
    const registration = await tx.registration.findFirst({
      where: { userId, status: "ACTIVE", registrationType: "VIP", ...(prize.competitionId ? { competitionId: prize.competitionId } : {}), ...(prize.educationLevelId ? { educationLevelId: prize.educationLevelId } : {}), ...(prize.subjectId ? { subjects: { some: { competitionSubject: { subjectId: prize.subjectId } } } } : {}) },
      select: { id: true },
    });
    if (!registration) throw new AppError("VALIDATION", "Peserta bukan pendaftar VIP aktif pada kombinasi jenjang dan mata pelajaran hadiah.");
    const published = await tx.rankingResult.findFirst({
      where: { userId, rankingRun: { status: "PUBLISHED", ...(prize.competitionId ? { competitionSubject: { competitionId: prize.competitionId } } : {}), ...(prize.subjectId ? { competitionSubject: { subjectId: prize.subjectId } } : {}) } },
      select: { rank: true },
    });
    if (!published) throw invalidState("Peserta belum memiliki hasil kompetisi resmi yang dipublikasikan.");
    const before = prize;
    const row = await tx.leaderboardPrize.update({
      where: { id: prizeId },
      data: { winnerUserId: userId, winnerAssignedAt: new Date(), winnerAssignedById: actor.id, winnerNote: note?.trim() || null, updatedById: actor.id },
    });
    await writeAudit(tx, { actor, action: "LEADERBOARD_PRIZE.ASSIGN_WINNER", entityType: "leaderboard_prizes", entityId: prizeId, before, after: { ...row, resultRank: published.rank } });
    return { prize: row, resultRank: published.rank };
  });
}
