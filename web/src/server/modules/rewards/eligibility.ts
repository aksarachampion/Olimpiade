import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/server/db";
import { DEMO_SLUG_PREFIX, excludeDemoCompetitions } from "@/lib/demo-event";
import { bigRewardCandidates, bigSlotKey, mainRewardCandidates, mainSlotKey, type Champion, type RewardKind } from "@/lib/reward";

/** Pembacaan kelayakan Big/Main Reward dari data pendaftaran & ranking yang sudah ada. */

export type SubjectCount = { total: number; vip: number; free: number };

/** Peserta unik aktif per jadwal mapel: COUNT(DISTINCT user), VIP + Gratis. */
export async function countParticipants(client: Tx, competitionId?: string): Promise<Map<string, SubjectCount>> {
  const rows = await client.$queryRaw<Array<{ id: string } & SubjectCount>>`
    SELECT rs.competition_subject_id AS id,
      COUNT(DISTINCT r.user_id)::int AS total,
      (COUNT(DISTINCT r.user_id) FILTER (WHERE r.registration_type = 'VIP'))::int AS vip,
      (COUNT(DISTINCT r.user_id) FILTER (WHERE r.registration_type = 'FREE'))::int AS free
    FROM registration_subjects rs
    JOIN registrations r ON r.id = rs.registration_id
    JOIN competitions c ON c.id = r.competition_id
    WHERE r.status = 'ACTIVE' AND c.event_type <> 'TRY_OUT' AND c.slug NOT LIKE ${`${DEMO_SLUG_PREFIX}%`}
      ${competitionId ? Prisma.sql`AND r.competition_id = ${competitionId}::uuid` : Prisma.empty}
    GROUP BY rs.competition_subject_id`;
  return new Map(rows.map(({ id, total, vip, free }) => [id, { total, vip, free }]));
}

export type ChampionRow = Champion & {
  counts: SubjectCount;
  name: string;
  school: string;
  subjectName: string;
  levelCode: string;
  levelName: string;
  eventName: string;
};

/** Semua peringkat 1 pada ranking yang sudah dipublikasikan (termasuk peringkat 1 kembar). */
export async function listChampions(client: Tx, counts: Map<string, SubjectCount>, competitionId?: string): Promise<ChampionRow[]> {
  const rows = await client.rankingResult.findMany({
    where: {
      rank: 1,
      rankingRun: { status: "PUBLISHED", competitionSubject: { ...(competitionId ? { competitionId } : {}), competition: excludeDemoCompetitions } },
    },
    orderBy: { id: "asc" },
    select: {
      userId: true,
      rank: true,
      rankingRun: {
        select: {
          competitionSubject: {
            select: {
              id: true,
              competitionId: true,
              competition: { select: { name: true } },
              subject: { select: { id: true, name: true, educationLevel: { select: { id: true, code: true, name: true } } } },
            },
          },
        },
      },
      examSession: {
        select: {
          registrationSubject: {
            select: { registration: { select: { registrationType: true, status: true, educationLevelId: true, fullNameSnapshot: true, schoolNameSnapshot: true } } },
          },
        },
      },
    },
  });
  return rows.map((row) => {
    const cs = row.rankingRun.competitionSubject;
    const reg = row.examSession.registrationSubject.registration;
    const count = counts.get(cs.id) ?? { total: 0, vip: 0, free: 0 };
    return {
      userId: row.userId,
      rank: row.rank,
      registrationType: reg.registrationType,
      registrationActive: reg.status === "ACTIVE",
      competitionId: cs.competitionId,
      competitionSubjectId: cs.id,
      subjectId: cs.subject.id,
      levelId: cs.subject.educationLevel.id,
      accountLevelId: reg.educationLevelId,
      participants: count.total,
      counts: count,
      name: reg.fullNameSnapshot,
      school: reg.schoolNameSnapshot,
      subjectName: cs.subject.name,
      levelCode: cs.subject.educationLevel.code,
      levelName: cs.subject.educationLevel.name,
      eventName: cs.competition.name,
    };
  });
}

export type RewardPrizeRow = {
  id: string;
  kind: RewardKind;
  name: string;
  imageKey: string | null;
  minimumParticipants: number;
  minimumWins: number;
  competitionId: string | null;
  educationLevelId: string | null;
};

export type RewardCandidate = {
  /** Kursi juara yang diperebutkan (unik per leaderboard/jenjang). */
  slotKey: string;
  prizeId: string;
  prizeName: string;
  prizeImageKey: string | null;
  kind: RewardKind;
  userId: string;
  name: string;
  school: string;
  competitionId: string;
  eventName: string;
  levelId: string;
  levelCode: string;
  levelName: string;
  wins: Array<{ competitionSubjectId: string; subjectName: string; counts: SubjectCount }>;
};

export async function listActiveRewards(client: Tx): Promise<RewardPrizeRow[]> {
  const rows = await client.leaderboardPrize.findMany({
    where: { kind: { in: ["BIG", "MAIN"] }, status: "ACTIVE" },
    orderBy: [{ kind: "asc" }, { minimumParticipants: "desc" }, { id: "asc" }],
    select: { id: true, kind: true, name: true, imageKey: true, minimumParticipants: true, minimumWins: true, competitionId: true, educationLevelId: true },
  });
  return rows.map((row) => ({ ...row, kind: row.kind as RewardKind }));
}

/** Main Reward yang berlaku di satu event & jenjang; pengaturan khusus event mengalahkan pengaturan semua event. */
export function mainRewardFor(rewards: RewardPrizeRow[], competitionId: string, levelId: string) {
  const mine = rewards.filter((r) => r.kind === "MAIN" && r.educationLevelId === levelId);
  return mine.find((r) => r.competitionId === competitionId) ?? mine.find((r) => !r.competitionId) ?? null;
}

/** Hitung ulang seluruh kandidat yang layak. Dipakai daftar admin DAN validasi saat konfirmasi/publikasi. */
export async function computeCandidates(client: Tx, competitionId?: string): Promise<RewardCandidate[]> {
  const rewards = await listActiveRewards(client);
  if (rewards.length === 0) return [];
  const champions = await listChampions(client, await countParticipants(client, competitionId), competitionId);

  const toCandidate = (reward: RewardPrizeRow, slotKey: string, wins: ChampionRow[]): RewardCandidate => {
    const first = wins[0]!;
    return {
      slotKey,
      prizeId: reward.id,
      prizeName: reward.name,
      prizeImageKey: reward.imageKey,
      kind: reward.kind,
      userId: first.userId,
      name: first.name,
      school: first.school,
      competitionId: first.competitionId,
      eventName: first.eventName,
      levelId: first.levelId,
      levelCode: first.levelCode,
      levelName: first.levelName,
      wins: wins.map((w) => ({ competitionSubjectId: w.competitionSubjectId, subjectName: w.subjectName, counts: w.counts })),
    };
  };

  return rewards.flatMap((reward) => {
    if (reward.kind === "BIG") {
      return bigRewardCandidates(champions, reward).map((c) => toCandidate(reward, bigSlotKey(reward.id, c.competitionSubjectId), [c]));
    }
    if (!reward.educationLevelId) return [];
    return mainRewardCandidates(champions, { ...reward, educationLevelId: reward.educationLevelId })
      .filter((m) => mainRewardFor(rewards, m.competitionId, m.levelId)?.id === reward.id)
      .map((m) => toCandidate(reward, mainSlotKey(m.competitionId, m.levelId), m.wins));
  });
}
