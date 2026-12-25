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

/** Bulan hadiah poin loyalti disimpan sebagai "YYYY-MM". */
export const PRIZE_MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Bulan berjalan menurut waktu Jakarta. */
export function currentPrizeMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}`;
}

/** "2026-12" → "Desember 2026". */
export function prizeMonthLabel(month: string) {
  if (!PRIZE_MONTH_PATTERN.test(month)) return month;
  return new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", year: "numeric", month: "long" }).format(new Date(`${month}-01T00:00:00Z`));
}

/** Peringkat kompetisi standar (1, 1, 3) untuk daftar yang sudah terurut dari poin tertinggi. */
export function rankByPoints<T extends { points: number }>(sorted: T[]): Array<T & { rank: number }> {
  const ranked: Array<T & { rank: number }> = [];
  sorted.forEach((row, i) => {
    const prev = ranked[i - 1];
    ranked.push({ ...row, rank: prev && prev.points === row.points ? prev.rank : i + 1 });
  });
  return ranked;
}

/** Alasan peserta tidak bisa menjadi juara hadiah utama mapel; null = boleh. */
export function subjectWinnerBlock(rank: number, registrationType: string) {
  if (rank !== 1) return "Hadiah utama hanya untuk peringkat 1 mapel.";
  if (registrationType !== "VIP") return "Peringkat 1 ini bukan peserta VIP.";
  return null;
}
