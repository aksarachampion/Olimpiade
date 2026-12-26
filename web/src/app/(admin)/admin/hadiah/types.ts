import type { RewardKind, RewardStatus } from "@/lib/reward";

export type RewardPrize = {
  id: string;
  kind: RewardKind;
  name: string;
  imageKey: string | null;
  minimumParticipants: number;
  minimumWins: number;
  status: "ACTIVE" | "INACTIVE";
  competitionId: string | null;
  educationLevelId: string | null;
  competition: { name: string } | null;
  winners: number;
};

export type Candidate = {
  slotKey: string;
  prizeId: string;
  prizeName: string;
  kind: RewardKind;
  userId: string;
  name: string;
  school: string;
  competitionId: string;
  eventName: string;
  levelCode: string;
  levelName: string;
  defaultAchievement: string;
  wins: Array<{ competitionSubjectId: string; subjectName: string; counts: { total: number; vip: number; free: number } }>;
};

type Snapshot = { status: RewardStatus; displayName: string; displaySchool: string; achievement: string | null; prizeName: string };

export type Winner = {
  id: string;
  slotKey: string;
  kind: RewardKind;
  userId: string;
  status: RewardStatus;
  displayName: string;
  displaySchool: string;
  achievement: string | null;
  defaultAchievement: string;
  prizeName: string;
  competitionId: string;
  eventName: string;
  levelCode: string;
  levelName: string;
  wins: Array<{ subjectName: string; participants: number }>;
  confirmedAt: string;
  confirmedBy: string;
  publishedAt: string | null;
  publishedBy: string | null;
  updatedAt: string;
  stillEligible: boolean;
  histories: Array<{
    id: string;
    action: string;
    fromStatus: RewardStatus | null;
    toStatus: RewardStatus;
    reason: string | null;
    createdAt: string;
    actor: { name: string };
    detail: { before: Snapshot | null; after: Snapshot };
  }>;
};

export type RewardData = { prizes: RewardPrize[]; candidates: Candidate[]; winners: Winner[] };

export const STATUS_LABEL: Record<RewardStatus, string> = { DRAFT: "Draft", PUBLISHED: "Dipublikasikan", REVERTED: "Dikembalikan ke Draft" };
