import "server-only";
import { db } from "@/server/db";
import { excludeDemoCompetitions } from "@/lib/demo-event";
import { bigRewardCandidates, bigSlotKey, mainRewardCandidates, mainSlotKey, rewardLevelLabel, targetReached, type RewardKind } from "@/lib/reward";
import { countParticipants, listActiveRewards, listChampions, mainRewardFor } from "./eligibility";

/** Data hadiah yang memang boleh ditampilkan pada leaderboard peserta. */
export type RewardCardData = {
  key: string;
  kind: RewardKind;
  prizeName: string;
  imageKey: string | null;
  levelLabel: string;
  winner: { id: string; name: string; school: string } | null;
  state: "LOCKED" | "UNLOCKED" | "WINNER";
  participants: number | null;
  minimumParticipants: number;
  minimumWins: number;
  openSubjects: number | null;
};

export async function listActiveRewardCards(): Promise<RewardCardData[]> {
  const rewards = await listActiveRewards(db);
  const levelIds = [...new Set(rewards.flatMap((reward) => reward.educationLevelId ? [reward.educationLevelId] : []))];
  const levels = levelIds.length
    ? await db.educationLevel.findMany({ where: { id: { in: levelIds } }, select: { id: true, code: true, name: true } })
    : [];
  const levelById = new Map(levels.map((level) => [level.id, rewardLevelLabel(level.code, level.name)]));
  return rewards.map((reward) => ({
    key: reward.id,
    kind: reward.kind,
    prizeName: reward.name,
    imageKey: reward.imageKey,
    levelLabel: reward.educationLevelId ? levelById.get(reward.educationLevelId) ?? "" : "",
    winner: null,
    state: "LOCKED",
    participants: null,
    minimumParticipants: reward.minimumParticipants,
    minimumWins: reward.minimumWins,
    openSubjects: null,
  }));
}

/** Data hitung internal hadiah; hanya field aman dari RewardCardData yang dikirim ke halaman peserta. */
type InternalRewardCardData = RewardCardData & {
  state: "LOCKED" | "UNLOCKED" | "WINNER";
  subjectName: string;
  participants: number;
  minimumParticipants: number;
  minimumWins: number;
  openSubjects: number;
  contenders: Array<{ name: string; school: string; wins: number; eligible: boolean; isMe: boolean }>;
};

const MAX_CONTENDERS = 10;

export async function getRewardCards(competitionId: string, subjectId: string, currentUserId?: string): Promise<RewardCardData[]> {
  const subjects = await db.competitionSubject.findMany({
    where: { competitionId, competition: excludeDemoCompetitions, subject: { tryoutSubtest: null } },
    select: { id: true, subjectId: true, subject: { select: { name: true, educationLevel: { select: { id: true, code: true, name: true } } } } },
  });
  const current = subjects.find((s) => s.subjectId === subjectId);
  if (!current) return [];
  const level = current.subject.educationLevel;
  const [rewards, counts, winners] = await Promise.all([
    listActiveRewards(db),
    countParticipants(db, competitionId),
    db.rewardWinner.findMany({
      where: {
        status: "PUBLISHED",
        competitionId,
        OR: [
          { slotKey: mainSlotKey(competitionId, level.id) },
          { slotKey: { startsWith: "BIG:" }, subjects: { some: { competitionSubjectId: current.id } } },
        ],
      },
      select: { id: true, slotKey: true, displayName: true, displaySchool: true, prizeName: true, prizeImageKey: true, prize: { select: { kind: true, minimumParticipants: true, minimumWins: true } } },
    }),
  ]);
  const champions = await listChampions(db, counts, competitionId);
  const total = (id: string) => counts.get(id)?.total ?? 0;
  const openSubjects = (minimum: number) => subjects.filter((s) => s.subject.educationLevel.id === level.id && targetReached(total(s.id), minimum)).length;
  const base = { levelLabel: rewardLevelLabel(level.code, level.name), subjectName: current.subject.name, participants: total(current.id) };

  // Pemenang resmi tetap tampil walaupun pengaturan hadiahnya kemudian dinonaktifkan.
  const cards: InternalRewardCardData[] = winners.map((w) => ({
    ...base,
    key: w.slotKey,
    kind: w.prize.kind as RewardKind,
    state: "WINNER",
    prizeName: w.prizeName,
    imageKey: w.prizeImageKey,
    minimumParticipants: w.prize.minimumParticipants,
    minimumWins: w.prize.minimumWins,
    openSubjects: openSubjects(w.prize.minimumParticipants),
    winner: { id: w.id, name: w.displayName, school: w.displaySchool },
    contenders: [],
  }));
  const taken = new Set(winners.map((w) => w.slotKey));
  const main = mainRewardFor(rewards, competitionId, level.id);
  const active = [...rewards.filter((r) => r.kind === "BIG" && (!r.competitionId || r.competitionId === competitionId)), ...(main ? [main] : [])];
  for (const reward of active) {
    const key = reward.kind === "BIG" ? bigSlotKey(reward.id, current.id) : mainSlotKey(competitionId, level.id);
    if (taken.has(key)) continue;
    const open = openSubjects(reward.minimumParticipants);
    const unlocked = reward.kind === "BIG" ? targetReached(base.participants, reward.minimumParticipants) : open >= reward.minimumWins;
    // Main Reward: yang baru punya 1–2 kemenangan sah juga tampil, supaya persaingannya terlihat.
    const contenders = reward.kind === "BIG"
      ? bigRewardCandidates(champions.filter((c) => c.competitionSubjectId === current.id), reward).map((c) => ({ person: c, wins: 1 }))
      : mainRewardCandidates(champions, { ...reward, educationLevelId: level.id, minimumWins: 1 }).map((m) => ({ person: m.wins[0]!, wins: m.wins.length }));
    cards.push({
      ...base,
      key,
      kind: reward.kind,
      state: unlocked ? "UNLOCKED" : "LOCKED",
      prizeName: reward.name,
      imageKey: reward.imageKey,
      minimumParticipants: reward.minimumParticipants,
      minimumWins: reward.minimumWins,
      openSubjects: open,
      winner: null,
      contenders: contenders
        .sort((a, b) => b.wins - a.wins || a.person.name.localeCompare(b.person.name, "id"))
        .slice(0, MAX_CONTENDERS)
        .map(({ person, wins }) => ({ name: person.name, school: person.school, wins, eligible: wins >= reward.minimumWins, isMe: person.userId === currentUserId })),
    });
  }
  return cards.sort((a, b) => a.kind.localeCompare(b.kind)).map(({ key, kind, prizeName, imageKey, levelLabel, winner, state, participants, minimumParticipants, minimumWins, openSubjects }) => ({
    key,
    kind,
    prizeName,
    imageKey,
    levelLabel,
    winner,
    state,
    participants,
    minimumParticipants,
    minimumWins,
    openSubjects,
  }));
}

export type RewardProgress = {
  eventName: string;
  rewards: Array<{ id: string; kind: RewardKind; name: string; imageKey: string | null; minimumParticipants: number; minimumWins: number; levelLabel: string | null; openSubjects: number; unlocked: boolean }>;
  subjects: Array<{ id: string; name: string; levelLabel: string; participants: number; bigTarget: number | null; mainTarget: number | null }>;
};

/** Ringkasan jumlah peserta vs target untuk semua mapel di event yang sedang berjalan. */
export async function listRewardProgress(): Promise<RewardProgress[]> {
  const rewards = await listActiveRewards(db);
  if (rewards.length === 0) return [];
  const [events, counts] = await Promise.all([
    db.competition.findMany({
      where: { ...excludeDemoCompetitions, status: { in: ["PUBLISHED", "REGISTRATION_CLOSED", "ONGOING"] } },
      orderBy: { eventStartAt: "desc" },
      select: {
        id: true,
        name: true,
        subjects: { select: { id: true, subject: { select: { name: true, sortOrder: true, educationLevel: { select: { id: true, code: true, name: true, sortOrder: true } } } } } },
      },
    }),
    countParticipants(db),
  ]);
  return events.flatMap((event) => {
    const big = rewards.filter((r) => r.kind === "BIG" && (!r.competitionId || r.competitionId === event.id));
    const levels = new Map(event.subjects.map((s) => [s.subject.educationLevel.id, s.subject.educationLevel]));
    const mains = [...levels.values()].sort((a, b) => a.sortOrder - b.sortOrder).flatMap((l) => {
      const reward = mainRewardFor(rewards, event.id, l.id);
      return reward ? [{ level: l, reward }] : [];
    });
    if ((big.length === 0 && mains.length === 0) || event.subjects.length === 0) return [];
    const open = (minimum: number, levelId?: string) =>
      event.subjects.filter((s) => (!levelId || s.subject.educationLevel.id === levelId) && targetReached(counts.get(s.id)?.total ?? 0, minimum)).length;
    const bigTarget = big.length ? Math.min(...big.map((r) => r.minimumParticipants)) : null;
    return [{
      eventName: event.name,
      rewards: [
        ...big.map((r) => {
          const openSubjects = open(r.minimumParticipants);
          return { id: r.id, kind: r.kind, name: r.name, imageKey: r.imageKey, minimumParticipants: r.minimumParticipants, minimumWins: 1, levelLabel: null, openSubjects, unlocked: openSubjects > 0 };
        }),
        ...mains.map(({ level, reward: r }) => {
          const openSubjects = open(r.minimumParticipants, level.id);
          return { id: r.id, kind: r.kind, name: r.name, imageKey: r.imageKey, minimumParticipants: r.minimumParticipants, minimumWins: r.minimumWins, levelLabel: rewardLevelLabel(level.code, level.name), openSubjects, unlocked: openSubjects >= r.minimumWins };
        }),
      ],
      subjects: event.subjects
        .map((s) => ({ ...s, level: s.subject.educationLevel }))
        .sort((a, b) => a.level.sortOrder - b.level.sortOrder || a.subject.sortOrder - b.subject.sortOrder)
        .map((s) => ({
          id: s.id,
          name: s.subject.name,
          levelLabel: rewardLevelLabel(s.level.code, s.level.name),
          participants: counts.get(s.id)?.total ?? 0,
          bigTarget,
          mainTarget: mains.find((m) => m.level.id === s.level.id)?.reward.minimumParticipants ?? null,
        })),
    }];
  });
}
