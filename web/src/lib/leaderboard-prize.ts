export const LEADERBOARD_PRIZE_TIERS = [
  { tier: 1, minimumParticipants: 1500, name: "Hadiah Utama 1" },
  { tier: 2, minimumParticipants: 1000, name: "Hadiah Utama 2" },
  { tier: 3, minimumParticipants: 500, name: "Hadiah Utama 3" },
] as const;

export function eligiblePrizeTier(vipParticipants: number) {
  if (!Number.isInteger(vipParticipants) || vipParticipants < 0) return null;
  if (vipParticipants >= 1500) return LEADERBOARD_PRIZE_TIERS[0];
  if (vipParticipants >= 1000) return LEADERBOARD_PRIZE_TIERS[1];
  if (vipParticipants >= 500) return LEADERBOARD_PRIZE_TIERS[2];
  return null;
}

export function combinePrizeScopes(scopedCounts: Map<string, number>) {
  return [...scopedCounts.entries()].map(([scope, count]) => ({ scope, count }));
}
