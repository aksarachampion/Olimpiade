import { posterResponse } from "@/server/modules/rewards/poster";
import { getPublishedWinner } from "@/server/modules/rewards/service";

export const runtime = "nodejs";

/** Poster publik; 404 begitu pemenang dikembalikan ke Draft. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const winner = await getPublishedWinner((await params).id);
  if (!winner) return new Response("Poster tidak ditemukan.", { status: 404, headers: { "Cache-Control": "no-store" } });
  const { kind, winnerName, school, prizeName, prizeImageKey, levelCode, levelName, subjects, achievement, eventName } = winner;
  return posterResponse({ kind, winnerName, school, prizeName, prizeImageKey, levelCode, levelName, subjects, achievement, eventName });
}
