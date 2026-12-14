import "server-only";
import { db } from "@/server/db";

/** Ringkasan admin poin loyalti: leaderboard (SUM delta per peserta) + ledger terbaru. */
export async function loyaltyOverview() {
  const [groups, ledger, totals, manualCount, holders] = await Promise.all([
    db.loyaltyTransaction.groupBy({
      by: ["userId"],
      _sum: { delta: true },
      _count: { _all: true },
      _max: { createdAt: true },
      orderBy: { _sum: { delta: "desc" } },
      take: 200,
    }),
    db.loyaltyTransaction.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        user: { select: { id: true, name: true, email: true, profile: { select: { fullName: true } } } },
        createdBy: { select: { name: true } },
        reversals: { select: { id: true } },
      },
    }),
    db.loyaltyTransaction.aggregate({ _sum: { delta: true }, _count: { _all: true } }),
    db.loyaltyTransaction.count({ where: { sourceType: "ADMIN_ADJUSTMENT" } }),
    db.loyaltyTransaction.groupBy({ by: ["userId"], having: { delta: { _sum: { gt: 0 } } }, orderBy: { userId: "asc" } }),
  ]);
  const users = await db.user.findMany({
    where: { id: { in: groups.map((g) => g.userId) } },
    select: {
      id: true,
      name: true,
      email: true,
      profile: { select: { fullName: true, schoolName: true, educationLevel: { select: { name: true } } } },
    },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  const board = groups.map((g, i) => {
    const u = byId.get(g.userId);
    return {
      rank: i + 1,
      userId: g.userId,
      name: u?.profile?.fullName || u?.name || "(akun terhapus)",
      email: u?.email ?? "",
      school: u?.profile?.schoolName ?? null,
      level: u?.profile?.educationLevel?.name ?? null,
      points: g._sum.delta ?? 0,
      txCount: g._count._all,
      lastAt: g._max.createdAt,
    };
  });
  return {
    board,
    ledger,
    stats: {
      totalPoints: totals._sum.delta ?? 0,
      transactions: totals._count._all,
      manualAdjustments: manualCount,
      participantsWithPoints: holders.length,
    },
  };
}
