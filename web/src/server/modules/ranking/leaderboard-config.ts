import "server-only";
import { z } from "zod";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { eligiblePrizeTier, PRIZE_MONTH_PATTERN, prizeMonthLabel, rankByPoints, subjectWinnerBlock } from "@/lib/leaderboard-prize";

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

/** Hapus hadiah yang belum punya pemenang. */
export async function deleteLeaderboardPrize(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const before = await tx.leaderboardPrize.findUnique({ where: { id } });
    if (!before) throw notFound("Hadiah");
    if (before.winnerUserId) throw invalidState("Hadiah yang sudah punya juara tidak bisa dihapus. Batalkan juaranya dulu atau nonaktifkan hadiahnya.");
    // Pemenang Big/Main Reward beserta riwayatnya tidak pernah dihapus.
    if (await tx.rewardWinner.count({ where: { prizeId: id } })) throw invalidState("Hadiah ini punya data pemenang yang harus disimpan. Nonaktifkan saja hadiahnya.");
    await tx.leaderboardPrize.delete({ where: { id } });
    await writeAudit(tx, { actor, action: "LEADERBOARD_PRIZE.DELETE", entityType: "leaderboard_prizes", entityId: id, before });
    return { id };
  });
}

/** Aktifkan/nonaktifkan hadiah. Hadiah nonaktif (beserta juaranya) tidak tampil di halaman peserta. */
export async function changePrizeStatus(actor: Actor, id: string, status: "ACTIVE" | "INACTIVE") {
  return db.$transaction(async (tx) => {
    const before = await tx.leaderboardPrize.findUnique({ where: { id } });
    if (!before) throw notFound("Hadiah");
    if (before.status === status) return before;
    const row = await tx.leaderboardPrize.update({ where: { id }, data: { status, updatedById: actor.id } });
    await writeAudit(tx, { actor, action: "LEADERBOARD_PRIZE.STATUS", entityType: "leaderboard_prizes", entityId: id, before, after: row });
    return row;
  });
}

/** Batalkan konfirmasi juara: hadiah kembali tanpa juara. Juara lama tetap tercatat di audit log. */
export async function clearPrizeWinner(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const before = await tx.leaderboardPrize.findUnique({ where: { id } });
    if (!before) throw notFound("Hadiah");
    if (!before.winnerUserId) throw invalidState("Hadiah ini belum punya juara.");
    const row = await tx.leaderboardPrize.update({
      where: { id },
      data: { winnerUserId: null, winnerAssignedAt: null, winnerAssignedById: null, winnerNote: null, updatedById: actor.id },
    });
    await writeAudit(tx, { actor, action: "LEADERBOARD_PRIZE.CLEAR_WINNER", entityType: "leaderboard_prizes", entityId: id, before, after: row });
    return row;
  });
}

export const prizeSchema = z
  .object({
    kind: z.enum(["SUBJECT", "LOYALTY"]).default("SUBJECT"),
    name: z.string().trim().min(3).max(150),
    description: z.string().trim().max(5000).optional().nullable(),
    imageKey: z.string().trim().max(500).optional().nullable(),
    tier: z.number().int().min(1).max(3).default(1),
    minimumParticipants: z.number().int().min(1).max(100000).default(1),
    status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
    periodMonth: z.string().regex(PRIZE_MONTH_PATTERN).optional().nullable(),
    competitionId: z.string().uuid().optional().nullable(),
    educationLevelId: z.string().uuid().optional().nullable(),
    subjectId: z.string().uuid().optional().nullable(),
  })
  // Hadiah loyalti hanya terikat bulan; hadiah utama hanya terikat event + mapel.
  .transform((d) =>
    d.kind === "LOYALTY"
      ? { ...d, tier: 1, minimumParticipants: 1, competitionId: null, educationLevelId: null, subjectId: null, periodMonth: d.periodMonth ?? null }
      : { ...d, periodMonth: null },
  );

export async function listLeaderboardPrizes() {
  return db.leaderboardPrize.findMany({
    // Big & Main Reward dikelola terpisah (modules/rewards).
    where: { kind: { in: ["SUBJECT", "LOYALTY"] } },
    orderBy: [{ kind: "asc" }, { periodMonth: "desc" }, { tier: "asc" }, { minimumParticipants: "desc" }],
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
  if (data.kind === "LOYALTY" && !data.periodMonth) throw new AppError("VALIDATION", "Pilih bulan hadiah poin loyalti.");
  if (data.kind === "SUBJECT" && (!data.competitionId || !data.educationLevelId || !data.subjectId)) {
    throw new AppError("VALIDATION", "Pilih event, jenjang, dan mata pelajaran hadiah utama.");
  }
  return db.$transaction(async (tx) => {
    const before = id ? await tx.leaderboardPrize.findUnique({ where: { id } }) : null;
    if (id && !before) throw notFound("Hadiah");
    if (before && before.kind !== data.kind) throw invalidState("Jenis hadiah tidak bisa diubah.");
    const scopeChanged = !!before && (before.competitionId !== data.competitionId || before.subjectId !== data.subjectId || before.periodMonth !== data.periodMonth);
    if (before?.winnerUserId && scopeChanged) throw invalidState("Juara hadiah ini sudah dikonfirmasi, jadi event, mapel, atau bulannya tidak bisa diubah.");
    if (data.kind === "LOYALTY") {
      const sameMonth = await tx.leaderboardPrize.findFirst({ where: { periodMonth: data.periodMonth, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
      if (sameMonth) throw new AppError("CONFLICT", `Hadiah poin loyalti ${prizeMonthLabel(data.periodMonth!)} sudah ada. Edit hadiah tersebut.`);
    }
    const row = id
      ? await tx.leaderboardPrize.update({ where: { id }, data: { ...data, updatedById: actor.id } })
      : await tx.leaderboardPrize.create({ data: { ...data, createdById: actor.id, updatedById: actor.id } });
    await writeAudit(tx, { actor, action: id ? "LEADERBOARD_PRIZE.UPDATE" : "LEADERBOARD_PRIZE.CREATE", entityType: "leaderboard_prizes", entityId: row.id, before, after: row });
    return row;
  });
}

/** Peserta aktif pada event + mapel hadiah. Jenjang tidak disaring terpisah: mapel sudah milik satu jenjang dan bisa diikuti jenjang tambahan. */
export async function prizeParticipantCount(prize: { competitionId: string | null; subjectId: string | null }) {
  if (!prize.competitionId || !prize.subjectId) return { total: 0, vip: 0, free: 0 };
  const where = { competitionId: prize.competitionId, status: "ACTIVE" as const, subjects: { some: { competitionSubject: { subjectId: prize.subjectId } } } };
  const [total, vip, free] = await Promise.all([
    db.registration.count({ where }),
    db.registration.count({ where: { ...where, registrationType: "VIP" } }),
    db.registration.count({ where: { ...where, registrationType: "FREE" } }),
  ]);
  return { total, vip, free };
}

export async function getPrizeEligibility() {
  const prizes = await listLeaderboardPrizes();
  const rows = [];
  for (const prize of prizes) {
    const counts = await prizeParticipantCount(prize);
    const targetMet = prize.kind === "LOYALTY" || counts.vip >= prize.minimumParticipants;
    rows.push({
      ...prize,
      counts,
      eligible: prize.status === "ACTIVE" && targetMet,
      eligibleTier: prize.kind === "SUBJECT" ? (eligiblePrizeTier(counts.vip)?.tier ?? null) : null,
      statusLabel: prize.status !== "ACTIVE" ? "Nonaktif" : prize.kind === "LOYALTY" ? "Aktif" : targetMet ? "Syarat terpenuhi" : "Belum memenuhi target",
    });
  }
  return rows;
}

export type PrizeCandidate = {
  userId: string;
  name: string;
  school: string | null;
  email: string;
  rank: number;
  detail: string;
  /** Alasan tidak bisa dipilih; null = bisa dikonfirmasi sebagai juara. */
  blocked: string | null;
};

const CANDIDATE_LIMIT = 10;

/** Saldo poin loyalti positif, terurut & berperingkat sama seperti leaderboard poin peserta (semua jenjang). */
async function rankedLoyaltyBalances() {
  const groups = await db.loyaltyTransaction.groupBy({
    by: ["userId"],
    where: { user: { role: "PARTICIPANT" } },
    _sum: { delta: true },
    having: { delta: { _sum: { gt: 0 } } },
    orderBy: [{ _sum: { delta: "desc" } }, { userId: "asc" }],
  });
  return rankByPoints(groups.map((g) => ({ userId: g.userId, points: g._sum.delta ?? 0 })));
}

const publishedRunOf = (prize: { competitionId: string | null; subjectId: string | null }) => ({
  status: "PUBLISHED" as const,
  competitionSubject: { competitionId: prize.competitionId ?? undefined, subjectId: prize.subjectId ?? undefined },
});

export const prizeCandidateSchema = z.object({ prizeId: z.string().uuid(), q: z.string().trim().max(100).optional() });

/** Cari calon juara berdasarkan nama, email, atau sekolah; urut dari peringkat teratas. */
export async function searchPrizeCandidates(raw: unknown): Promise<{ candidates: PrizeCandidate[] }> {
  const { prizeId, q } = prizeCandidateSchema.parse(raw);
  const prize = await db.leaderboardPrize.findUnique({ where: { id: prizeId } });
  if (!prize) throw notFound("Hadiah");
  const contains = q ? { contains: q, mode: "insensitive" as const } : null;

  if (prize.kind === "LOYALTY") {
    const ranked = await rankedLoyaltyBalances();
    const matches = contains
      ? new Set(
          (
            await db.user.findMany({
              where: {
                role: "PARTICIPANT",
                loyalty: { some: {} },
                OR: [{ name: contains }, { email: contains }, { profile: { is: { fullName: contains } } }, { profile: { is: { schoolName: contains } } }],
              },
              select: { id: true },
            })
          ).map((u) => u.id),
        )
      : null;
    const picked = ranked.filter((r) => !matches || matches.has(r.userId)).slice(0, CANDIDATE_LIMIT);
    const users = await db.user.findMany({
      where: { id: { in: picked.map((r) => r.userId) } },
      select: { id: true, name: true, email: true, profile: { select: { fullName: true, schoolName: true } } },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    return {
      candidates: picked.map((r) => {
        const u = byId.get(r.userId);
        return {
          userId: r.userId,
          name: u?.profile?.fullName || u?.name || "Peserta",
          school: u?.profile?.schoolName ?? null,
          email: u?.email ?? "",
          rank: r.rank,
          detail: `${r.points.toLocaleString("id-ID")} poin`,
          blocked: null,
        };
      }),
    };
  }

  if (!prize.competitionId || !prize.subjectId) return { candidates: [] };
  const rows = await db.rankingResult.findMany({
    where: {
      rankingRun: publishedRunOf(prize),
      ...(contains
        ? {
            OR: [
              { user: { name: contains } },
              { user: { email: contains } },
              { examSession: { registrationSubject: { registration: { fullNameSnapshot: contains } } } },
              { examSession: { registrationSubject: { registration: { schoolNameSnapshot: contains } } } },
            ],
          }
        : {}),
    },
    orderBy: [{ rank: "asc" }, { id: "asc" }],
    take: CANDIDATE_LIMIT,
    select: {
      userId: true,
      rank: true,
      user: { select: { email: true } },
      examSession: { select: { registrationSubject: { select: { registration: { select: { registrationType: true, fullNameSnapshot: true, schoolNameSnapshot: true } } } } } },
    },
  });
  return {
    candidates: rows.map((r) => {
      const reg = r.examSession.registrationSubject.registration;
      return {
        userId: r.userId,
        name: reg.fullNameSnapshot,
        school: reg.schoolNameSnapshot,
        email: r.user.email,
        rank: r.rank,
        detail: reg.registrationType === "VIP" ? "VIP" : "Gratis",
        blocked: subjectWinnerBlock(r.rank, reg.registrationType),
      };
    }),
  };
}

/** Konfirmasi juara: hadiah utama wajib peringkat 1 mapel; hadiah loyalti wajib punya saldo poin positif. */
export async function assignPrizeWinner(actor: Actor, prizeId: string, userId: string, note?: string) {
  const prize = await db.leaderboardPrize.findUnique({ where: { id: prizeId } });
  if (!prize) throw notFound("Hadiah");
  if (prize.kind === "BIG" || prize.kind === "MAIN") throw invalidState("Pemenang Big/Main Reward dikonfirmasi dari menu Big & Main Reward.");
  if (prize.status !== "ACTIVE") throw invalidState("Hadiah tidak aktif.");

  let resultRank: number;
  if (prize.kind === "LOYALTY") {
    const entry = (await rankedLoyaltyBalances()).find((r) => r.userId === userId);
    if (!entry) throw invalidState("Peserta belum memiliki poin loyalti.");
    resultRank = entry.rank;
  } else {
    const counts = await prizeParticipantCount(prize);
    if (counts.vip < prize.minimumParticipants) throw invalidState("Jumlah peserta VIP belum memenuhi syarat hadiah.");
    const published = await db.rankingResult.findFirst({
      where: { userId, rankingRun: publishedRunOf(prize) },
      select: { rank: true, examSession: { select: { registrationSubject: { select: { registration: { select: { status: true, registrationType: true } } } } } } },
    });
    if (!published) throw invalidState("Peserta belum memiliki hasil kompetisi resmi yang dipublikasikan.");
    const registration = published.examSession.registrationSubject.registration;
    if (registration.status !== "ACTIVE") throw invalidState("Pendaftaran peserta ini tidak aktif.");
    const blocked = subjectWinnerBlock(published.rank, registration.registrationType);
    if (blocked) throw new AppError("VALIDATION", blocked);
    resultRank = published.rank;
  }

  return db.$transaction(async (tx) => {
    const row = await tx.leaderboardPrize.update({
      where: { id: prizeId },
      data: { winnerUserId: userId, winnerAssignedAt: new Date(), winnerAssignedById: actor.id, winnerNote: note?.trim() || null, updatedById: actor.id },
    });
    await writeAudit(tx, { actor, action: "LEADERBOARD_PRIZE.ASSIGN_WINNER", entityType: "leaderboard_prizes", entityId: prizeId, before: prize, after: { ...row, resultRank } });
    return { prize: row, resultRank };
  });
}
