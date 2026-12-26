import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db, type Tx } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { MAIN_REWARD_LEVELS, defaultAchievement, type RewardKind } from "@/lib/reward";
import { computeCandidates, type RewardCandidate } from "./eligibility";
import type { PosterData } from "./poster";

const lock = (tx: Tx, key: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;

/* ---------------- Pengaturan hadiah ---------------- */

export const rewardSchema = z.object({
  kind: z.enum(["BIG", "MAIN"]),
  name: z.string().trim().min(3, "Nama hadiah minimal 3 karakter").max(150),
  imageKey: z.string().regex(/^leaderboard-prizes\/[\w.-]+$/).nullish(),
  minimumParticipants: z.number().int().min(1).max(1_000_000),
  minimumWins: z.number().int().min(1).max(50).default(1),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  /** Kosong = berlaku untuk semua event. */
  competitionId: z.string().uuid().nullish(),
  educationLevelId: z.string().uuid().nullish(),
});

export async function saveReward(actor: Actor, raw: unknown, id?: string) {
  const input = rewardSchema.parse(raw);
  const main = input.kind === "MAIN";
  if (main && !input.educationLevelId) throw new AppError("VALIDATION", "Pilih jenjang Main Reward.");
  const data = {
    ...input,
    imageKey: input.imageKey ?? null,
    competitionId: input.competitionId ?? null,
    educationLevelId: main ? input.educationLevelId! : null,
    minimumWins: main ? input.minimumWins : 1,
    tier: 1,
  };
  return db.$transaction(async (tx) => {
    await lock(tx, "reward-config");
    const before = id ? await tx.leaderboardPrize.findUnique({ where: { id }, include: { _count: { select: { rewardWinners: true } } } }) : null;
    if (id && (!before || (before.kind !== "BIG" && before.kind !== "MAIN"))) throw notFound("Hadiah");
    if (before && (before.kind !== data.kind || before.educationLevelId !== data.educationLevelId)) throw invalidState("Jenis atau jenjang hadiah tidak bisa diubah.");
    if (before && before._count.rewardWinners > 0 && before.competitionId !== data.competitionId) {
      throw invalidState("Hadiah ini sudah punya pemenang, jadi event-nya tidak bisa diubah.");
    }
    if (main) {
      const level = await tx.educationLevel.findUnique({ where: { id: data.educationLevelId! }, select: { code: true } });
      if (!level || !MAIN_REWARD_LEVELS.some((l) => l.code === level.code)) throw new AppError("VALIDATION", "Main Reward hanya untuk jenjang SD, SMP, SMA, dan Mahasiswa.");
      const twin = await tx.leaderboardPrize.findFirst({
        where: { kind: "MAIN", educationLevelId: data.educationLevelId, competitionId: data.competitionId, ...(id ? { id: { not: id } } : {}) },
        select: { id: true },
      });
      if (twin) throw new AppError("CONFLICT", "Main Reward untuk jenjang dan event ini sudah ada. Edit hadiah tersebut.");
    }
    const row = id
      ? await tx.leaderboardPrize.update({ where: { id }, data: { ...data, updatedById: actor.id } })
      : await tx.leaderboardPrize.create({ data: { ...data, createdById: actor.id, updatedById: actor.id } });
    await writeAudit(tx, { actor, action: id ? "REWARD.UPDATE" : "REWARD.CREATE", entityType: "leaderboard_prizes", entityId: row.id, before, after: row });
    return row;
  });
}

/* ---------------- Pemenang ---------------- */

const winnerInclude = {
  prize: { select: { kind: true, name: true, imageKey: true, status: true } },
  competition: { select: { name: true } },
  educationLevel: { select: { code: true, name: true } },
  confirmedBy: { select: { name: true } },
  publishedBy: { select: { name: true } },
  subjects: {
    orderBy: { competitionSubjectId: "asc" },
    select: { competitionSubjectId: true, participantCount: true, competitionSubject: { select: { subject: { select: { id: true, name: true } } } } },
  },
} satisfies Prisma.RewardWinnerInclude;

type WinnerRow = Prisma.RewardWinnerGetPayload<{ include: typeof winnerInclude }>;

const subjectNames = (w: WinnerRow) => w.subjects.map((s) => s.competitionSubject.subject.name);

/** Bagian yang dicatat di riwayat: siapa, tampil sebagai apa, hadiah apa, dari mapel mana. */
const snapshot = (w: WinnerRow) => ({
  status: w.status,
  userId: w.userId,
  displayName: w.displayName,
  displaySchool: w.displaySchool,
  achievement: w.achievement,
  prizeName: w.prizeName,
  subjects: w.subjects.map((s) => ({ name: s.competitionSubject.subject.name, participants: s.participantCount })),
});

async function record(tx: Tx, actor: Actor, action: string, before: WinnerRow | null, after: WinnerRow, reason?: string) {
  await tx.rewardWinnerHistory.create({
    data: {
      rewardWinnerId: after.id,
      action,
      fromStatus: before?.status ?? null,
      toStatus: after.status,
      actorId: actor.id,
      reason: reason || null,
      detail: { before: before ? snapshot(before) : null, after: snapshot(after) },
    },
  });
  await writeAudit(tx, {
    actor,
    action: `REWARD_WINNER.${action}`,
    entityType: "reward_winners",
    entityId: after.id,
    before: before ? snapshot(before) : undefined,
    after: snapshot(after),
    reason,
  });
}

/** Kunci pengaturan, kursi juara, lalu ranking mapelnya supaya kelayakan tidak berubah di tengah konfirmasi. */
async function lockAndFind(tx: Tx, match: { slotKey: string; userId: string; competitionId: string }): Promise<RewardCandidate | null> {
  await lock(tx, "reward-config");
  await lock(tx, `reward-slot:${match.slotKey}`);
  const pick = async () => (await computeCandidates(tx, match.competitionId)).find((c) => c.slotKey === match.slotKey && c.userId === match.userId) ?? null;
  const first = await pick();
  if (!first) return null;
  for (const id of first.wins.map((w) => w.competitionSubjectId).sort()) await lock(tx, `ranking-publish:${id}`);
  return pick();
}

const NOT_ELIGIBLE = "Peserta ini tidak (atau tidak lagi) memenuhi syarat: harus VIP aktif, peringkat 1, dan jumlah peserta mapelnya mencapai target.";

const displayFields = {
  displayName: z.string().trim().min(2, "Nama minimal 2 karakter").max(150),
  displaySchool: z.string().trim().min(2, "Asal sekolah minimal 2 karakter").max(200),
  achievement: z.string().trim().max(200).nullish(),
};

export const confirmWinnerSchema = z.object({
  slotKey: z.string().min(5).max(200),
  userId: z.string().uuid(),
  competitionId: z.string().uuid(),
  displayName: displayFields.displayName.optional(),
  displaySchool: displayFields.displaySchool.optional(),
  achievement: displayFields.achievement,
  publish: z.boolean().default(false),
  /** Wajib true untuk mengganti orang pada kursi yang sudah punya draft. */
  replace: z.boolean().default(false),
});

/** Konfirmasi juara dari daftar kandidat: simpan sebagai draft, atau langsung publikasikan. */
export async function confirmWinner(actor: Actor, raw: unknown) {
  const input = confirmWinnerSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const candidate = await lockAndFind(tx, input);
    const before = await tx.rewardWinner.findUnique({ where: { slotKey: input.slotKey }, include: winnerInclude });
    if (before?.status === "PUBLISHED") throw new AppError("CONFLICT", `Juaranya sudah dipublikasikan atas nama ${before.displayName}. Kembalikan ke Draft dulu untuk mengubahnya.`);
    if (before && before.userId !== input.userId && !input.replace) throw new AppError("CONFLICT", `Sudah ada draft pemenang atas nama ${before.displayName}. Muat ulang halaman lalu pilih Ganti Pemenang.`);
    if (!candidate) throw invalidState(NOT_ELIGIBLE);

    const now = new Date();
    const data = {
      prizeId: candidate.prizeId,
      competitionId: candidate.competitionId,
      educationLevelId: candidate.levelId,
      userId: candidate.userId,
      displayName: input.displayName ?? candidate.name,
      displaySchool: input.displaySchool ?? candidate.school,
      achievement: input.achievement || null,
      prizeName: candidate.prizeName,
      prizeImageKey: candidate.prizeImageKey,
      confirmedAt: now,
      confirmedById: actor.id,
      // Kursi yang pernah ditarik tetap berstatus REVERTED sampai dipublikasikan lagi.
      status: input.publish ? ("PUBLISHED" as const) : (before?.status ?? ("DRAFT" as const)),
      ...(input.publish ? { publishedAt: now, publishedById: actor.id } : {}),
    };
    const subjects = candidate.wins.map((w) => ({ competitionSubjectId: w.competitionSubjectId, participantCount: w.counts.total }));
    const after = before
      ? await tx.rewardWinner.update({ where: { id: before.id }, data: { ...data, subjects: { deleteMany: {}, create: subjects } }, include: winnerInclude })
      : await tx.rewardWinner.create({ data: { ...data, slotKey: candidate.slotKey, subjects: { create: subjects } }, include: winnerInclude });
    await record(tx, actor, input.publish ? "CONFIRM_PUBLISH" : before && before.userId !== after.userId ? "REPLACE" : "CONFIRM", before, after);
    return { id: after.id, status: after.status };
  });
}

/** Ambil baris pemenang terbaru setelah kursinya dikunci. */
async function lockedWinner(tx: Tx, id: string) {
  const seat = await tx.rewardWinner.findUnique({ where: { id }, select: { slotKey: true } });
  if (!seat) throw notFound("Pemenang");
  await lock(tx, "reward-config");
  await lock(tx, `reward-slot:${seat.slotKey}`);
  return tx.rewardWinner.findUniqueOrThrow({ where: { id }, include: winnerInclude });
}

/** Publikasikan (ulang) draft. Kelayakan dihitung ulang dari data terbaru. */
export async function publishWinner(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const before = await lockedWinner(tx, id);
    if (before.status === "PUBLISHED") throw new AppError("CONFLICT", "Pemenang ini sudah dipublikasikan.");
    const candidate = await lockAndFind(tx, before);
    if (!candidate) throw invalidState(NOT_ELIGIBLE);
    const after = await tx.rewardWinner.update({
      where: { id },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
        publishedById: actor.id,
        prizeId: candidate.prizeId,
        prizeName: candidate.prizeName,
        prizeImageKey: candidate.prizeImageKey,
        subjects: { deleteMany: {}, create: candidate.wins.map((w) => ({ competitionSubjectId: w.competitionSubjectId, participantCount: w.counts.total })) },
      },
      include: winnerInclude,
    });
    await record(tx, actor, before.status === "REVERTED" ? "REPUBLISH" : "PUBLISH", before, after);
    return { id, status: after.status };
  });
}

/** Tarik dari publik. Data pemenang & riwayat tetap tersimpan. */
export async function revertWinner(actor: Actor, id: string, reason: string) {
  return db.$transaction(async (tx) => {
    const before = await lockedWinner(tx, id);
    if (before.status !== "PUBLISHED") throw invalidState("Pemenang ini belum dipublikasikan.");
    const after = await tx.rewardWinner.update({ where: { id }, data: { status: "REVERTED" }, include: winnerInclude });
    await record(tx, actor, "REVERT", before, after, reason);
    return { id, status: after.status };
  });
}

export const editWinnerSchema = z.object(displayFields);

export async function editWinner(actor: Actor, id: string, raw: unknown) {
  const input = editWinnerSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const before = await lockedWinner(tx, id);
    if (before.status === "PUBLISHED") throw invalidState("Kembalikan ke Draft dulu sebelum mengubah data pemenang.");
    const after = await tx.rewardWinner.update({ where: { id }, data: { ...input, achievement: input.achievement || null }, include: winnerInclude });
    await record(tx, actor, "EDIT", before, after);
    return { id, status: after.status };
  });
}

/* ---------------- Panel admin ---------------- */

export async function getRewardAdmin() {
  const [prizes, candidates, winners] = await Promise.all([
    db.leaderboardPrize.findMany({
      where: { kind: { in: ["BIG", "MAIN"] } },
      orderBy: [{ kind: "asc" }, { createdAt: "asc" }],
      select: {
        id: true, kind: true, name: true, imageKey: true, minimumParticipants: true, minimumWins: true, status: true, competitionId: true, educationLevelId: true,
        competition: { select: { name: true } },
        _count: { select: { rewardWinners: true } },
      },
    }),
    computeCandidates(db),
    db.rewardWinner.findMany({
      orderBy: { updatedAt: "desc" },
      include: { ...winnerInclude, histories: { orderBy: { id: "desc" }, select: { id: true, action: true, fromStatus: true, toStatus: true, reason: true, detail: true, createdAt: true, actor: { select: { name: true } } } } },
    }),
  ]);
  const eligible = new Set(candidates.map((c) => `${c.slotKey}|${c.userId}`));
  return {
    prizes: prizes.map(({ _count, ...p }) => ({ ...p, winners: _count.rewardWinners })),
    candidates: candidates.map((c) => ({ ...c, defaultAchievement: defaultAchievement(c.kind, c.wins.map((w) => w.subjectName)) })),
    winners: winners.map((w) => ({
      id: w.id,
      slotKey: w.slotKey,
      kind: w.prize.kind as RewardKind,
      userId: w.userId,
      status: w.status,
      displayName: w.displayName,
      displaySchool: w.displaySchool,
      achievement: w.achievement,
      defaultAchievement: defaultAchievement(w.prize.kind as RewardKind, subjectNames(w)),
      prizeName: w.prizeName,
      competitionId: w.competitionId,
      eventName: w.competition.name,
      levelCode: w.educationLevel.code,
      levelName: w.educationLevel.name,
      wins: w.subjects.map((s) => ({ subjectName: s.competitionSubject.subject.name, participants: s.participantCount })),
      confirmedAt: w.confirmedAt,
      confirmedBy: w.confirmedBy.name,
      publishedAt: w.publishedAt,
      publishedBy: w.publishedBy?.name ?? null,
      updatedAt: w.updatedAt,
      /** false = ranking/target/hadiah berubah sehingga peserta tidak lagi layak; admin perlu memeriksa. */
      stillEligible: eligible.has(`${w.slotKey}|${w.userId}`),
      histories: w.histories,
    })),
  };
}

/* ---------------- Data poster ---------------- */

const posterOf = (w: WinnerRow): PosterData => {
  const kind = w.prize.kind as RewardKind;
  // Sebelum terbit, poster mengikuti pengaturan hadiah terbaru (itulah yang disalin saat publikasi).
  const live = w.status !== "PUBLISHED";
  return {
    kind,
    winnerName: w.displayName,
    school: w.displaySchool,
    prizeName: live ? w.prize.name : w.prizeName,
    prizeImageKey: live ? w.prize.imageKey : w.prizeImageKey,
    levelCode: w.educationLevel.code,
    levelName: w.educationLevel.name,
    subjects: subjectNames(w),
    achievement: w.achievement || defaultAchievement(kind, subjectNames(w)),
    eventName: w.competition.name,
  };
};

export const posterPreviewSchema = z.object({
  winnerId: z.string().uuid().optional(),
  slotKey: z.string().max(200).optional(),
  userId: z.string().uuid().optional(),
  competitionId: z.string().uuid().optional(),
  name: z.string().trim().max(150).optional(),
  school: z.string().trim().max(200).optional(),
  achievement: z.string().trim().max(200).optional(),
});

/** Pratinjau poster admin: dari pemenang tersimpan atau langsung dari kandidat, dengan isian yang belum disimpan. */
export async function previewPoster(raw: unknown): Promise<PosterData> {
  const q = posterPreviewSchema.parse(raw);
  let base: PosterData;
  if (q.winnerId) {
    const row = await db.rewardWinner.findUnique({ where: { id: q.winnerId }, include: winnerInclude });
    if (!row) throw notFound("Pemenang");
    base = posterOf(row);
  } else {
    if (!q.competitionId) throw new AppError("VALIDATION", "Kandidat belum dipilih.");
    const c = (await computeCandidates(db, q.competitionId)).find((x) => x.slotKey === q.slotKey && x.userId === q.userId);
    if (!c) throw notFound("Kandidat");
    const subjects = c.wins.map((w) => w.subjectName);
    base = {
      kind: c.kind, winnerName: c.name, school: c.school, prizeName: c.prizeName, prizeImageKey: c.prizeImageKey, levelCode: c.levelCode, levelName: c.levelName,
      subjects, achievement: defaultAchievement(c.kind, subjects), eventName: c.eventName,
    };
  }
  return { ...base, winnerName: q.name || base.winnerName, school: q.school || base.school, achievement: q.achievement || base.achievement };
}

/* ---------------- Publik (hanya PUBLISHED) ---------------- */

const toPublic = (w: WinnerRow) => ({
  id: w.id,
  ...posterOf(w),
  publishedAt: w.publishedAt,
  /** Versi untuk URL poster, supaya gambar lama tidak dipakai setelah diperbarui. */
  version: w.updatedAt.getTime(),
  competitionId: w.competitionId,
  subjectList: w.subjects.map((s) => ({ id: s.competitionSubject.subject.id, name: s.competitionSubject.subject.name, participants: s.participantCount })),
});
export type PublicWinner = ReturnType<typeof toPublic>;

export async function listPublishedWinners(take = 60): Promise<PublicWinner[]> {
  const rows = await db.rewardWinner.findMany({ where: { status: "PUBLISHED" }, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take, include: winnerInclude });
  return rows.map(toPublic);
}

export async function getPublishedWinner(id: string): Promise<PublicWinner | null> {
  if (!z.string().uuid().safeParse(id).success) return null;
  const row = await db.rewardWinner.findFirst({ where: { id, status: "PUBLISHED" }, include: winnerInclude });
  return row ? toPublic(row) : null;
}
