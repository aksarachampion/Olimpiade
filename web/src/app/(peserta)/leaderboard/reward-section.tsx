import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { Badge, Card } from "@/components/ui/primitives";
import type { RewardCardData, RewardProgress } from "@/server/modules/rewards/board";

const n = (value: number) => value.toLocaleString("id-ID");
const imageUrl = (key: string) => `/api/leaderboard-prizes/images?key=${encodeURIComponent(key)}`;

function Progress({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex justify-between gap-2 text-xs"><span className="text-ink-muted">{label}</span><b className="tabular">{n(value)} / {n(target)} {unit}</b></span>
      <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(value, target)} className="h-2 overflow-hidden rounded-full bg-canvas">
        <span className="block h-full rounded-full bg-brand-blue" style={{ width: `${Math.min(100, (value / target) * 100)}%` }} />
      </span>
    </div>
  );
}

function RewardCard({ card }: { card: RewardCardData }) {
  const locked = card.state === "LOCKED";
  const big = card.kind === "BIG";
  return (
    <Card as="article" className={`flex flex-col gap-3 ${card.state === "WINNER" ? "border-2 border-brand-lime" : ""}`}>
      <div className="relative overflow-hidden rounded-2xl bg-canvas">
        {card.imageKey ? (
          // eslint-disable-next-line @next/next/no-img-element -- gambar privat disajikan melalui route otorisasi
          <img src={imageUrl(card.imageKey)} alt={card.prizeName} className={`aspect-video w-full object-contain ${locked ? "opacity-35 grayscale" : ""}`} />
        ) : (
          <span className={`flex aspect-video w-full items-center justify-center text-ink-muted ${locked ? "opacity-35" : ""}`}><Icon name="star" size={48} /></span>
        )}
        {locked && (
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-brand-navy text-white shadow-lg"><Icon name="lock" size={26} /></span>
          </span>
        )}
      </div>
      <span className="flex flex-wrap items-center gap-2">
        <Badge tone="blue">{big ? "Big Reward" : `Main Reward ${card.levelLabel}`}</Badge>
        {card.state === "LOCKED" && <Badge tone="gray">LOCKED</Badge>}
        {card.state === "UNLOCKED" && <Badge tone="green">UNLOCKED</Badge>}
        {card.state === "WINNER" && <Badge tone="lime">PEMENANG RESMI</Badge>}
      </span>
      <b className="text-lg">{card.prizeName}</b>
      {card.winner ? (
        <div className="flex flex-col items-center gap-1 rounded-2xl bg-canvas px-4 py-4 text-center">
          <span className="text-lg font-bold">{card.winner.name}</span>
          <span className="text-sm text-ink-muted">{card.winner.school}</span>
          <Link href={`/pemenang/${card.winner.id}`} className="mt-2 inline-flex min-h-11 items-center rounded-full bg-brand-blue px-5 text-sm font-semibold text-white">Lihat poster</Link>
        </div>
      ) : (
        <>
          <Progress label={`Peserta ${card.subjectName}`} value={card.participants} target={card.minimumParticipants} unit="peserta" />
          {!big && <Progress label={`Mapel ${card.levelLabel} yang sudah mencapai target`} value={card.openSubjects} target={card.minimumWins} unit="mapel" />}
          <p className="text-sm text-ink-muted">
            {locked ? "Hadiah belum terbuka. " : "Hadiah terbuka! "}
            {big ? "Untuk juara 1 VIP di mapel ini." : `Untuk peserta VIP yang juara 1 di minimal ${card.minimumWins} mapel jenjang ${card.levelLabel}.`}
          </p>
          {card.contenders.length > 0 && (
            <div className="flex flex-col gap-2 rounded-2xl bg-canvas p-4">
              <span className="text-sm font-bold">Calon juara</span>
              <ul className="flex flex-col gap-2 text-sm">
                {card.contenders.map((c, i) => (
                  <li key={`${c.name}-${i}`} className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 flex-col"><b>{c.name}{c.isMe ? " (kamu)" : ""}</b><span className="text-xs text-ink-muted">{c.school}</span></span>
                    <Badge tone={c.eligible ? "green" : "gray"}>{big ? "Peringkat 1" : `${c.wins} dari ${card.minimumWins} juara 1`}</Badge>
                  </li>
                ))}
              </ul>
              <span className="text-xs text-ink-muted">Belum resmi. Pemenang ditetapkan setelah dikonfirmasi admin.</span>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

export function RewardCards({ cards }: { cards: RewardCardData[] }) {
  if (cards.length === 0) return null;
  return (
    <section aria-label="Big Reward dan Main Reward" className="grid gap-4 md:grid-cols-2">
      {cards.map((card) => <RewardCard key={card.key} card={card} />)}
    </section>
  );
}

function Target({ participants, target }: { participants: number; target: number | null }) {
  if (target === null) return <>-</>;
  const open = participants >= target;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {!open && <Icon name="lock" size={14} />}
      <span className={open ? "font-semibold text-success" : "text-ink-muted"}>{open ? "Terbuka" : `Target ${n(target)}`}</span>
    </span>
  );
}

/** Progres target semua mapel; tetap terlihat walaupun ranking belum dipublikasikan. */
export function RewardOverview({ events, open = false }: { events: RewardProgress[]; open?: boolean }) {
  return events.map((event) => (
    <Card key={event.eventName} className="flex flex-col gap-4">
      <details open={open}>
        <summary className="min-h-11 cursor-pointer content-center font-bold">Progres hadiah · {event.eventName}</summary>
        <ul className="mt-3 flex flex-wrap gap-3">
          {event.rewards.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line p-3 text-sm">
              {r.imageKey && (
                // eslint-disable-next-line @next/next/no-img-element -- gambar privat disajikan melalui route otorisasi
                <img src={imageUrl(r.imageKey)} alt="" className={`size-20 rounded-xl object-contain ${r.unlocked ? "" : "opacity-35 grayscale"}`} />
              )}
              <span className="flex flex-col">
                <b className="flex items-center gap-1.5">{!r.unlocked && <Icon name="lock" size={16} />}{r.name}</b>
                <span className="text-xs font-semibold">{r.unlocked ? "UNLOCKED" : "LOCKED"} · {r.openSubjects} mapel sudah mencapai target</span>
                <span className="text-xs text-ink-muted">
                  {r.kind === "BIG" ? `Big Reward · juara 1 VIP, mapel minimal ${n(r.minimumParticipants)} peserta` : `Main Reward ${r.levelLabel} · juara 1 VIP di ${r.minimumWins} mapel, masing-masing minimal ${n(r.minimumParticipants)} peserta`}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="text-xs text-ink-muted"><tr><th className="py-2 pr-4 font-semibold">Mata pelajaran</th><th className="py-2 pr-4 font-semibold">Peserta</th><th className="py-2 pr-4 font-semibold">Big Reward</th><th className="py-2 font-semibold">Main Reward</th></tr></thead>
            <tbody>
              {event.subjects.map((s) => (
                <tr key={s.id} className="border-t border-line">
                  <td className="py-2.5 pr-4">{s.name} · {s.levelLabel}</td>
                  <td className="tabular py-2.5 pr-4 font-semibold">{n(s.participants)}</td>
                  <td className="py-2.5 pr-4"><Target participants={s.participants} target={s.bigTarget} /></td>
                  <td className="py-2.5"><Target participants={s.participants} target={s.mainTarget} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Card>
  ));
}
