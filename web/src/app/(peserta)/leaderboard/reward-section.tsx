import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { Badge, Card } from "@/components/ui/primitives";
import type { RewardCardData } from "@/server/modules/rewards/board";

const imageUrl = (key: string) => `/api/leaderboard-prizes/images?key=${encodeURIComponent(key)}`;

function RewardCard({ card }: { card: RewardCardData }) {
  const big = card.kind === "BIG";
  return (
    <Card as="article" className={`flex flex-col gap-3 ${card.winner ? "border-2 border-brand-lime" : ""}`}>
      <div className="relative overflow-hidden rounded-2xl bg-canvas">
        {card.imageKey ? (
          // eslint-disable-next-line @next/next/no-img-element -- gambar privat disajikan melalui route otorisasi
          <img src={imageUrl(card.imageKey)} alt={card.prizeName} className="aspect-video max-h-72 w-full object-contain" />
        ) : (
          <span className="flex aspect-video w-full items-center justify-center text-ink-muted"><Icon name="star" size={48} /></span>
        )}
      </div>
      <span className="flex flex-wrap items-center gap-2">
        <Badge tone="blue">{big ? "Big Reward" : `Main Reward${card.levelLabel ? ` ${card.levelLabel}` : ""}`}</Badge>
        {card.winner && <Badge tone="lime">PEMENANG RESMI</Badge>}
      </span>
      <b className="text-lg">{card.prizeName}</b>
      {card.winner ? (
        <div className="flex flex-col items-center gap-1 rounded-2xl bg-canvas px-4 py-4 text-center">
          <span className="text-lg font-bold">{card.winner.name}</span>
          <span className="text-sm text-ink-muted">{card.winner.school}</span>
          <Link href={`/pemenang/${card.winner.id}`} className="mt-2 inline-flex min-h-11 items-center rounded-full bg-brand-blue px-5 text-sm font-semibold text-white">Lihat poster</Link>
        </div>
      ) : <p className="text-sm text-ink-muted">Informasi hadiah untuk leaderboard.</p>}
    </Card>
  );
}

export function RewardCards({ cards }: { cards: RewardCardData[] }) {
  if (cards.length === 0) return null;
  return (
    <section aria-label="Hadiah leaderboard" className="grid gap-4 md:grid-cols-2">
      {cards.map((card) => <RewardCard key={card.key} card={card} />)}
    </section>
  );
}
