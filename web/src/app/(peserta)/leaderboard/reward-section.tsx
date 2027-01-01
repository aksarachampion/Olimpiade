import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { Badge, Card } from "@/components/ui/primitives";
import type { RewardCardData } from "@/server/modules/rewards/board";

const imageUrl = (key: string) => `/api/leaderboard-prizes/images?key=${encodeURIComponent(key)}`;

function RewardCard({ card }: { card: RewardCardData }) {
  const big = card.kind === "BIG";
  const locked = card.state === "LOCKED";
  const progressCount = big ? card.participants : card.openSubjects;
  const progressTarget = big ? card.minimumParticipants : card.minimumWins;
  const progress = progressCount === null ? null : Math.min(100, Math.round((progressCount / progressTarget) * 100));
  const ruleNote = big
    ? `Big Reward terbuka setelah leaderboard mapel ini mencapai minimal ${card.minimumParticipants.toLocaleString("id-ID")} peserta. Pemenang harus peserta VIP aktif yang meraih peringkat 1.`
    : `Main Reward terbuka setelah minimal ${card.minimumWins} mapel jenjang ${card.levelLabel || "ini"} masing-masing mencapai ${card.minimumParticipants.toLocaleString("id-ID")} peserta. Pemenang harus peserta VIP aktif dengan jumlah juara 1 yang memenuhi target.`;

  return (
    <Card as="article" className={`flex min-w-0 flex-col gap-3 ${big ? "sm:flex-row sm:items-center" : ""} ${card.winner ? "border-2 border-brand-lime" : ""} ${locked ? "border-dashed bg-canvas/70" : ""}`}>
      <div className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-canvas ${big ? "h-32 w-full sm:h-36 sm:w-36" : "h-28 w-full"}`}>
        {card.imageKey ? (
          // eslint-disable-next-line @next/next/no-img-element -- gambar privat disajikan melalui route otorisasi
          <img src={imageUrl(card.imageKey)} alt={card.prizeName} className={`max-h-full max-w-full object-contain p-2 ${locked ? "opacity-50 grayscale" : ""}`} />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-ink-muted"><Icon name="star" size={big ? 40 : 32} /></span>
        )}
        {locked && <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-brand-navy/55 text-white"><Icon name="lock" size={28} /><span className="text-xs font-bold uppercase tracking-wide">Terkunci</span></div>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone="blue">{big ? "Big Reward" : `Main Reward${card.levelLabel ? ` ${card.levelLabel}` : ""}`}</Badge>
          {locked && <Badge tone="amber">Belum terbuka</Badge>}
          {!locked && !card.winner && <Badge tone="green">Target tercapai</Badge>}
          {card.winner && <Badge tone="lime">PEMENANG RESMI</Badge>}
        </span>
        <b className="text-lg">{card.prizeName}</b>
        {locked && (
          <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface/80 p-3">
            {progressCount === null ? (
              <p className="text-sm font-semibold text-ink-muted">Target peserta dan pemenang akan diperbarui setelah event berjalan.</p>
            ) : (
              <>
                <p className="text-sm font-semibold">{big ? `${progressCount.toLocaleString("id-ID")} / ${card.minimumParticipants.toLocaleString("id-ID")} peserta pada mapel ini` : `${progressCount.toLocaleString("id-ID")} / ${card.minimumWins.toLocaleString("id-ID")} mapel sudah mencapai target peserta`}</p>
                <div role="progressbar" aria-label={big ? "Progres jumlah peserta Big Reward" : "Progres mapel Main Reward"} aria-valuemin={0} aria-valuemax={progressTarget} aria-valuenow={Math.min(progressCount, progressTarget)} className="h-2 overflow-hidden rounded-full bg-canvas">
                  <div className="h-full rounded-full bg-brand-blue transition-[width] duration-500" style={{ width: `${progress}%` }} />
                </div>
              </>
            )}
          </div>
        )}
        {card.winner ? (
          <div className="flex flex-col items-start gap-1 rounded-2xl bg-canvas px-4 py-3">
            <span className="text-base font-bold">{card.winner.name}</span>
            <span className="text-sm text-ink-muted">{card.winner.school}</span>
            <Link href={`/pemenang/${card.winner.id}`} className="mt-1 inline-flex min-h-10 items-center rounded-full bg-brand-blue px-5 text-sm font-semibold text-white">Lihat poster</Link>
          </div>
        ) : !locked ? <p className="text-sm text-ink-muted">Target sudah tercapai. Juara ditentukan dari hasil leaderboard dan syarat VIP.</p> : null}
        <p className="border-t border-line pt-2 text-xs leading-relaxed text-ink-muted">{ruleNote}</p>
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
