import "server-only";
import { db } from "@/server/db";

/**
 * Leaderboard loyalti sederhana: saldo = SUM(delta) per peserta dari ledger.
 * Hanya saldo positif yang diperingkat. Yang ditampilkan hanya nama dan poin.
 * Saldo sama → peringkat sama (peringkat kompetisi standar: 1, 1, 3).
 */
export async function getLoyaltyLeaderboard(userId: string, take = 10) {
  const groups = await db.loyaltyTransaction.groupBy({
    by: ["userId"],
    where: { user: { role: "PARTICIPANT" } },
    _sum: { delta: true },
    having: { delta: { _sum: { gt: 0 } } },
    orderBy: [{ _sum: { delta: "desc" } }, { userId: "asc" }],
  });

  const totalRanked = groups.length;
  const ranked: { userId: string; points: number; rank: number }[] = [];
  groups.forEach((g, i) => {
    const points = g._sum.delta ?? 0;
    const prev = ranked[i - 1];
    ranked.push({ userId: g.userId, points, rank: prev && prev.points === points ? prev.rank : i + 1 });
  });

  const top = ranked.slice(0, take);
  const me = ranked.find((r) => r.userId === userId) ?? null;
  const users = await db.user.findMany({
    where: { id: { in: [...top.map((t) => t.userId), ...(me ? [me.userId] : [])] } },
    select: { id: true, name: true },
  });
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  const toRow = (r: (typeof ranked)[number]) => ({
    rank: r.rank,
    name: nameOf.get(r.userId) ?? "Peserta",
    points: r.points,
    isMe: r.userId === userId,
  });

  return {
    totalRanked,
    top: top.map(toRow),
    me: me ? toRow(me) : null,
    meInTop: !!me && top.some((t) => t.userId === userId),
  };
}
