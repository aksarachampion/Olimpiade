import Link from "next/link";
import { AksaReaction } from "@/components/brand/aksa-reaction";
import { AksaSteps } from "@/components/brand/aksa-steps";
import { ButtonLink, Card } from "@/components/ui/primitives";
import { formatScore } from "@/lib/tryout";
import type { IrtEventResult, ScoreStats } from "@/server/modules/irt/results";
import { BuyEvaluation } from "./buy-evaluation";

const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col rounded-2xl bg-canvas p-3">
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className="tabular text-lg font-semibold">{value}</dd>
    </div>
  );
}

/** Skor dan peringkat peserta ditonjolkan; angka seluruh peserta jadi pembanding di bawahnya. */
function Stats({ score, rank, stats, focus, href }: { score: number; rank: number | null; stats: ScoreStats; focus: string; href?: string }) {
  const gap = score - stats.average;
  return (
    <div className="flex flex-col gap-2.5">
      <dl className="grid gap-2.5 sm:grid-cols-2">
        <div className="bg-hero-gradient relative flex flex-col gap-1 rounded-3xl p-5 text-white sm:p-6">
          <dt className="text-sm font-semibold">Skor IRT kamu</dt>
          <dd className="tabular text-5xl leading-none font-bold sm:text-6xl">{formatScore(score)}</dd>
          <dd className="mt-2 self-start rounded-full bg-white/20 px-3 py-1 text-xs font-bold">
            {formatScore(Math.abs(gap))} poin {gap >= 0 ? "di atas" : "di bawah"} rata-rata
          </dd>
        </div>
        <div className="flex flex-col gap-1 rounded-3xl bg-brand-lime p-5 text-brand-navy sm:p-6">
          <dt className="text-sm font-semibold">Peringkat kamu</dt>
          <dd className="tabular text-5xl leading-none font-bold sm:text-6xl">{rank ? `#${rank}` : "-"}</dd>
          <dd className="mt-2 self-start rounded-full bg-brand-navy px-3 py-1 text-xs font-bold text-white">dari {stats.participants} peserta</dd>
        </div>
      </dl>
      <dl className="grid grid-cols-3 gap-2.5">
        <Figure label="Tertinggi" value={formatScore(stats.max)} />
        <Figure label="Terendah" value={formatScore(stats.min)} />
        <Figure label="Rata-rata" value={formatScore(stats.average)} />
      </dl>
      {rank && rank <= 3 ? <AksaReaction row mood="juara" /> : gap >= 0 ? <AksaReaction row mood="hebat" /> : <AksaSteps focus={focus} href={href} />}
    </div>
  );
}

/** Hasil IRT: ringkasan untuk semua peserta, evaluasi rinci untuk VIP atau pembeli akses. */
export function IrtResult({ result }: { result: IrtEventResult }) {
  const isTryout = result.eventType === "TRY_OUT";
  if (!result.published) {
    return isTryout ? (
      <Card className="text-sm text-ink-muted">Hasil {result.event} belum diumumkan. Kamu akan menerima notifikasi setelah panitia mempublikasikannya.</Card>
    ) : null;
  }
  // Subtes dengan skor terendah jadi saran langkah Aksa; tautannya hanya bila peserta punya akses.
  const weakest = result.subjects.filter((s) => s.attempted).sort((a, b) => a.score - b.score)[0];
  const pembahasanHref = (s: typeof weakest) => (result.access && s?.evaluation ? `/hasil/pembahasan/${s.competitionSubjectId}` : undefined);
  return (
    <section aria-label="Hasil IRT" className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3.5">
        <div className="flex flex-col">
          <span className="text-xs font-bold text-brand-blue-deep">{isTryout ? "TRY OUT · IRT 2PL" : "REGULER · IRT 2PL"}</span>
          <h2 className="text-lg font-bold">{result.event}</h2>
          <span className="text-sm text-ink-muted">{result.fullName} · {result.school}</span>
        </div>
        {result.overall && <Stats score={result.overall.score} rank={result.overall.rank} stats={result.overall.stats} focus={weakest?.subject.replace(/^TO · /, "") ?? "latihan soal"} href={pembahasanHref(weakest)} />}
        {isTryout ? (
          <>
            <ul className="flex flex-col">
              {result.subjects.map((s, i) => (
                <li key={s.competitionSubjectId} className="flex items-center justify-between gap-3 border-t border-line-soft py-2 text-sm">
                  <span>{i + 1}. {s.subject.replace(/^TO · /, "")}{!s.attempted && <span className="text-ink-muted"> (tidak dikerjakan)</span>}</span>
                  <span className="tabular font-semibold">{formatScore(s.score)}</span>
                </li>
              ))}
            </ul>
            <ButtonLink href={`/leaderboard/tryout?event=${result.competitionId}`} variant="outline" className="self-start">Leaderboard Try Out</ButtonLink>
          </>
        ) : (
          result.subjects.filter((s) => s.attempted).map((s) => (
            <div key={s.competitionSubjectId} className="flex flex-col gap-2">
              <span className="text-sm font-semibold">{s.subject}</span>
              <Stats score={s.score} rank={s.rank} stats={s.stats} focus={s.subject} href={pembahasanHref(s)} />
            </div>
          ))
        )}
        <p className="text-xs text-ink-muted">Skor dihitung dengan IRT 2PL dari pola jawabanmu.{isTryout ? " Nilai akhir adalah rata-rata tujuh subtes." : ""}</p>
      </Card>

      {result.access ? (
        <Card className="flex flex-col gap-3">
          <h2 className="text-[17px] font-bold">Evaluasi</h2>
          {result.subjects.every((s) => !s.evaluation) && <p className="text-sm text-ink-muted">Belum ada data evaluasi untukmu di event ini.</p>}
          {result.subjects.map((s) => {
            const e = s.evaluation;
            if (!e) return null;
            const gap = s.score - s.stats.average;
            return (
              <div key={s.competitionSubjectId} className="flex flex-col gap-2 border-t border-line-soft pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{s.subject.replace(/^TO · /, "")}</span>
                  <span className={`text-xs font-bold ${gap >= 0 ? "text-success" : "text-warning"}`}>
                    {gap >= 0 ? "Kekuatan" : "Perlu ditingkatkan"}: {formatScore(Math.abs(gap))} poin {gap >= 0 ? "di atas" : "di bawah"} rata-rata
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <Figure label="Benar" value={String(e.correct)} />
                  <Figure label="Salah" value={String(e.wrong)} />
                  <Figure label="Kosong" value={String(e.blank)} />
                  <Figure label="Di atas peserta" value={`${Math.round(e.percentile)}%`} />
                </dl>
                <Link href={`/hasil/pembahasan/${s.competitionSubjectId}`} className="self-start text-sm font-semibold text-brand-blue-deep hover:underline">
                  Detail per soal & pembahasan
                </Link>
              </div>
            );
          })}
        </Card>
      ) : (
        <Card className="flex flex-col items-start gap-2">
          <h2 className="text-[17px] font-bold">Evaluasi & pembahasan</h2>
          <p className="text-sm text-ink-muted">Analisis per {isTryout ? "subtes" : "mapel"}, jawaban benar/salah, dan pembahasan untuk event ini. Tidak mengubah skor maupun peringkat.</p>
          {result.pendingPayment ? (
            <ButtonLink href="/pembayaran" variant="outline">Lihat tagihan yang berjalan</ButtonLink>
          ) : (
            <BuyEvaluation competitionId={result.competitionId} label={`Buka evaluasi · ${rupiah(result.price)}`} />
          )}
        </Card>
      )}
    </section>
  );
}
