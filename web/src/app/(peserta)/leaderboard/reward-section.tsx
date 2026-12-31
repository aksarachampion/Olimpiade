import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { Badge, Card } from "@/components/ui/primitives";
import type { RewardCardData } from "@/server/modules/rewards/board";

const imageUrl = (key: string) => `/api/leaderboard-prizes/images?key=${encodeURIComponent(key)}`;

function RewardCard({ card }: { card: RewardCardData }) {
  const big = card.kind === "BIG";
  return (
    <Card as="article" className={`flex min-w-0 flex-col gap-3 ${big ? "sm:flex-row sm:items-center" : ""} ${card.winner ? "border-2 border-brand-lime" : ""}`}>
      <div className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-canvas ${big ? "h-32 w-full sm:h-36 sm:w-36" : "h-28 w-full"}`}>
        {card.imageKey ? (
          // eslint-disable-next-line @next/next/no-img-element -- gambar privat disajikan melalui route otorisasi
          <img src={imageUrl(card.imageKey)} alt={card.prizeName} className="max-h-full max-w-full object-contain p-2" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-ink-muted"><Icon name="star" size={big ? 40 : 32} /></span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone="blue">{big ? "Big Reward" : `Main Reward${card.levelLabel ? ` ${card.levelLabel}` : ""}`}</Badge>
          {card.winner && <Badge tone="lime">PEMENANG RESMI</Badge>}
        </span>
        <b className="text-lg">{card.prizeName}</b>
        {card.winner ? (
          <div className="flex flex-col items-start gap-1 rounded-2xl bg-canvas px-4 py-3">
            <span className="text-base font-bold">{card.winner.name}</span>
            <span className="text-sm text-ink-muted">{card.winner.school}</span>
            <Link href={`/pemenang/${card.winner.id}`} className="mt-1 inline-flex min-h-10 items-center rounded-full bg-brand-blue px-5 text-sm font-semibold text-white">Lihat poster</Link>
          </div>
        ) : <p className="text-sm text-ink-muted">Informasi hadiah untuk leaderboard.</p>}
      </div>
    </Card>
  );
}

export function RewardCards({ cards }: { cards: RewardCardData[] }) {
  if (cards.length === 0) return null;
  const bigCards = cards.filter((card) => card.kind === "BIG");
  const levelOrder = ["SD", "SMP", "SMA", "Mahasiswa"];
  const mainCards = cards.filter((card) => card.kind === "MAIN").sort((a, b) => {
    const ai = levelOrder.indexOf(a.levelLabel);
    const bi = levelOrder.indexOf(b.levelLabel);
    return (ai < 0 ? levelOrder.length : ai) - (bi < 0 ? levelOrder.length : bi);
  });
  return (
    <section aria-label="Hadiah leaderboard" className="flex flex-col gap-4">
      {bigCards.map((card) => <RewardCard key={card.key} card={card} />)}
      {mainCards.length > 0 && <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">
        {mainCards.map((card) => <RewardCard key={card.key} card={card} />)}
      </div>}
    </section>
  );
}
