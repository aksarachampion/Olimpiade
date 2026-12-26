import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PublicShell } from "@/components/rewards/public-shell";
import { ShareLink } from "@/components/rewards/share-link";
import { Badge, Card } from "@/components/ui/primitives";
import { MEDAL_TONE } from "@/lib/medal-tone";
import { rewardLevelLabel } from "@/lib/reward";
import { listPublicLeaderboard } from "@/server/modules/ranking/service";
import { getPublishedWinner } from "@/server/modules/rewards/service";

const loadWinner = cache(getPublishedWinner);

export async function generateMetadata({ params }: PageProps<"/pemenang/[id]">): Promise<Metadata> {
  const winner = await loadWinner((await params).id);
  if (!winner) return { title: "Pemenang tidak ditemukan", robots: { index: false, follow: false } };
  const title = `${winner.winnerName}, pemenang ${winner.prizeName}`;
  const image = { url: `/pemenang/${winner.id}/poster?v=${winner.version}`, width: 1080, height: 1350, alt: title };
  return {
    title,
    description: `${winner.achievement} · ${winner.eventName}`,
    robots: { index: false, follow: false },
    openGraph: { title, description: winner.achievement, images: [image] },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Pengumuman publik satu pemenang: poster + leaderboard mapel yang dimenangkan. */
export default async function PemenangDetailPage({ params, searchParams }: PageProps<"/pemenang/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const winner = await loadWinner(id);
  if (!winner) notFound();
  const subject = winner.subjectList.find((s) => s.id === one(sp.mapel)) ?? winner.subjectList[0];
  const page = Math.min(1000, Math.max(1, Number.parseInt(one(sp.halaman) ?? "1", 10) || 1));
  const board = subject ? await listPublicLeaderboard({ eventId: winner.competitionId, subjectId: subject.id, page }) : null;
  const pages = board ? Math.max(1, Math.ceil(board.total / board.pageSize)) : 1;
  const level = rewardLevelLabel(winner.levelCode, winner.levelName);
  const href = (mapel: string, halaman = 1) => `/pemenang/${id}?mapel=${mapel}${halaman > 1 ? `&halaman=${halaman}` : ""}#leaderboard`;
  const poster = `/pemenang/${id}/poster?v=${winner.version}`;

  return (
    <PublicShell>
      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,420px)_1fr]">
        {/* eslint-disable-next-line @next/next/no-img-element -- poster dirender dinamis, tidak boleh di-cache pengoptimal gambar */}
        <img src={poster} alt={`Poster pemenang ${winner.winnerName}`} width={1080} height={1350} className="h-auto w-full rounded-[28px] shadow-md" />
        <Card className="flex flex-col gap-4">
          <span className="flex flex-wrap gap-2">
            <Badge tone="lime">{winner.kind === "BIG" ? "Big Reward" : "Main Reward"}</Badge>
            <Badge tone="green">Pemenang resmi</Badge>
          </span>
          <div className="flex flex-col gap-1">
            <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em]">{winner.winnerName}</h1>
            <p className="text-sm text-ink-muted">{winner.school}</p>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-ink-muted">Hadiah</dt><dd className="font-semibold">{winner.prizeName}</dd>
            <dt className="text-ink-muted">Jenjang</dt><dd className="font-semibold">{level}</dd>
            <dt className="text-ink-muted">Pencapaian</dt><dd className="font-semibold">{winner.achievement}</dd>
            <dt className="text-ink-muted">Event</dt><dd className="font-semibold">{winner.eventName}</dd>
          </dl>
          <div className="flex flex-wrap gap-2">
            <ShareLink title={`${winner.winnerName}, pemenang ${winner.prizeName}`} />
            <a href={poster} download={`poster-pemenang-${id}.png`} className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-sm font-semibold">Unduh poster</a>
          </div>
          <Link href="/pemenang" className="text-sm font-semibold text-brand-blue-deep">Lihat semua pemenang</Link>
        </Card>
      </div>

      {subject && board && (
        <section id="leaderboard" aria-labelledby="judul-leaderboard" className="flex flex-col gap-3">
          <h2 id="judul-leaderboard" className="text-lg font-bold">Leaderboard {subject.name} · {level}</h2>
          {winner.subjectList.length > 1 && (
            <nav aria-label="Pilih mata pelajaran" className="flex flex-wrap gap-2">
              {winner.subjectList.map((s) => (
                <Link key={s.id} href={href(s.id)} aria-current={s.id === subject.id ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold ${s.id === subject.id ? "border-brand-blue bg-brand-blue-soft text-brand-blue-deep" : "border-line text-ink-muted"}`}>
                  {s.name}
                </Link>
              ))}
            </nav>
          )}
          <p className="text-sm text-ink-muted">{subject.participants.toLocaleString("id-ID")} peserta terdaftar</p>
          {board.rows.length === 0 ? (
            <Card className="px-4 py-8 text-center text-sm text-ink-muted">Belum ada data peringkat di halaman ini.</Card>
          ) : (
            <Card className="overflow-x-auto p-0 sm:p-0">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead className="bg-canvas text-xs text-ink-muted">
                  <tr><th className="px-4 py-3 font-semibold">Peringkat</th><th className="px-4 py-3 font-semibold">Nama</th><th className="px-4 py-3 font-semibold">Asal sekolah/universitas</th><th className="px-4 py-3 font-semibold">Predikat</th></tr>
                </thead>
                <tbody>
                  {board.rows.map((row, i) => (
                    <tr key={`${row.rank}-${i}`} className="border-t border-line">
                      <td className="tabular px-4 py-3">{row.rank}</td>
                      <td className="px-4 py-3 font-semibold">{row.name}</td>
                      <td className="px-4 py-3 text-ink-muted">{row.school}</td>
                      <td className="px-4 py-3"><span className={`rounded-full px-3 py-1 text-xs font-bold ${MEDAL_TONE[row.medal]}`}>{row.predikat}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
          {pages > 1 && (
            <nav aria-label="Halaman" className="flex items-center justify-between gap-3 text-sm">
              {page > 1 ? <Link href={href(subject.id, page - 1)} className="font-bold text-brand-blue-deep">Sebelumnya</Link> : <span />}
              <span className="text-ink-muted">Halaman {page} dari {pages}</span>
              {page < pages ? <Link href={href(subject.id, page + 1)} className="font-bold text-brand-blue-deep">Berikutnya</Link> : <span />}
            </nav>
          )}
        </section>
      )}
    </PublicShell>
  );
}
