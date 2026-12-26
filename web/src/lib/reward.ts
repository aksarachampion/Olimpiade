/**
 * Aturan Big Reward & Main Reward (murni, tanpa database, agar mudah diuji).
 * Kuota menghitung semua peserta aktif (VIP + Gratis), tetapi hanya VIP peringkat 1 yang bisa menang.
 */

export const BIG_REWARD_DEFAULT_PARTICIPANTS = 1500;
export const MAIN_REWARD_DEFAULT_PARTICIPANTS = 1000;
export const MAIN_REWARD_DEFAULT_WINS = 3;

/** Jenjang yang punya Main Reward. */
export const MAIN_REWARD_LEVELS = [
  { code: "SD", label: "SD" },
  { code: "SMP", label: "SMP" },
  { code: "SMA", label: "SMA" },
  { code: "UNIVERSITAS", label: "Mahasiswa" },
] as const;

export const rewardLevelLabel = (code: string, fallback: string) => MAIN_REWARD_LEVELS.find((l) => l.code === code)?.label ?? fallback;

export type RewardKind = "BIG" | "MAIN";
export type RewardStatus = "DRAFT" | "PUBLISHED" | "REVERTED";

/** Peringkat 1 di satu leaderboard mapel (satu event). */
export type Champion = {
  userId: string;
  registrationType: "VIP" | "FREE";
  registrationActive: boolean;
  rank: number;
  competitionId: string;
  competitionSubjectId: string;
  subjectId: string;
  /** Jenjang mapel. */
  levelId: string;
  /** Jenjang akun peserta pada pendaftaran event ini. */
  accountLevelId: string;
  /** Total peserta unik mapel (VIP + Gratis). */
  participants: number;
};

export const targetReached = (participants: number, minimum: number) => participants >= minimum;

/** Hanya VIP aktif di peringkat 1 yang boleh menjadi kandidat hadiah apa pun. */
export const canWin = (c: Champion) => c.registrationType === "VIP" && c.registrationActive && c.rank === 1;

export function bigRewardCandidates<T extends Champion>(champions: T[], reward: { minimumParticipants: number; competitionId: string | null }): T[] {
  return champions.filter(
    (c) => canWin(c) && targetReached(c.participants, reward.minimumParticipants) && (!reward.competitionId || reward.competitionId === c.competitionId),
  );
}

export type MainCandidate<T extends Champion> = { userId: string; competitionId: string; levelId: string; wins: T[] };

/** Kemenangan sah dikelompokkan per peserta per event; mapel sama tidak dihitung dua kali. */
export function mainRewardCandidates<T extends Champion>(
  champions: T[],
  reward: { minimumParticipants: number; minimumWins: number; educationLevelId: string; competitionId: string | null },
): MainCandidate<T>[] {
  const groups = new Map<string, MainCandidate<T>>();
  for (const c of champions) {
    if (!canWin(c) || !targetReached(c.participants, reward.minimumParticipants)) continue;
    if (c.levelId !== reward.educationLevelId || c.accountLevelId !== reward.educationLevelId) continue;
    if (reward.competitionId && reward.competitionId !== c.competitionId) continue;
    const key = `${c.competitionId}:${c.userId}`;
    const group = groups.get(key) ?? { userId: c.userId, competitionId: c.competitionId, levelId: c.levelId, wins: [] };
    if (!group.wins.some((w) => w.subjectId === c.subjectId)) group.wins.push(c);
    groups.set(key, group);
  }
  return [...groups.values()].filter((g) => g.wins.length >= reward.minimumWins);
}

/** Kursi juara: satu pemenang per leaderboard (Big) dan satu per jenjang per event (Main). */
export const bigSlotKey = (prizeId: string, competitionSubjectId: string) => `BIG:${prizeId}:${competitionSubjectId}`;
export const mainSlotKey = (competitionId: string, levelId: string) => `MAIN:${competitionId}:${levelId}`;

/** Kalimat pencapaian bawaan untuk poster & pengumuman. */
export function defaultAchievement(kind: RewardKind, subjects: string[]) {
  if (kind === "BIG") return `Juara 1 ${subjects[0] ?? ""}`.trim();
  const list = subjects.length > 1 ? `${subjects.slice(0, -1).join(", ")} dan ${subjects[subjects.length - 1]}` : (subjects[0] ?? "");
  return `Juara 1 di ${subjects.length} mata pelajaran: ${list}`;
}
