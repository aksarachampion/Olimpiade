import { Card } from "@/components/ui/primitives";

export type PrizeCardData = {
  id: string;
  name: string;
  description: string | null;
  imageKey: string | null;
  winnerUser: { name: string; profile: { fullName: string; schoolName: string } | null } | null;
};

/** Kartu hadiah + podium tunggal juara 1 setelah admin mengonfirmasi. */
export function PrizeCard({ prize, label, note }: { prize: PrizeCardData; label: string; note?: string }) {
  const winner = prize.winnerUser;
  return (
    <Card className="flex flex-col gap-2">
      {prize.imageKey && (
        // eslint-disable-next-line @next/next/no-img-element -- gambar privat disajikan melalui route otorisasi
        <img src={`/api/leaderboard-prizes/images?key=${encodeURIComponent(prize.imageKey)}`} alt={prize.name} className="aspect-square w-full rounded-2xl object-cover" />
      )}
      <span className="text-xs font-semibold text-brand-blue-deep">{label}</span>
      <b>{prize.name}</b>
      {prize.description && <p className="text-sm text-ink-muted">{prize.description}</p>}
      {note && <span className="text-xs text-ink-muted">{note}</span>}
      {winner && (
        <div className="mt-auto flex flex-col items-center gap-1 rounded-2xl border-2 border-brand-lime px-4 py-4 text-center shadow-md">
          <span className="text-xs font-bold text-ink-muted">Juara 1</span>
          <span className="text-lg font-bold">{winner.profile?.fullName || winner.name}</span>
          {winner.profile?.schoolName && <span className="text-sm text-ink-muted">{winner.profile.schoolName}</span>}
        </div>
      )}
    </Card>
  );
}
