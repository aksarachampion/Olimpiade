import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Badge, ButtonLink, Card, cx } from "@/components/ui/primitives";
import {
  breakdown,
  certificates,
  leaderboard,
  myResult,
  type BoardRow,
} from "@/lib/sample/hasil";
import { requireParticipant } from "@/server/auth/session";
import { SubjectTabs } from "./subject-tabs";
import CountUp from "@/components/reactbits/CountUp";
import ShinyText from "@/components/reactbits/ShinyText";

export const metadata: Metadata = { title: "Hasil & Sertifikat" };

export default async function HasilPage() {
  const user = await requireParticipant();
  // Baris "kamu" di leaderboard memakai nama akun yang sedang login.
  const rows = leaderboard.map((r) =>
    r.isMe ? { ...r, name: `${user.name} (kamu)` } : r,
  );

  return (
    <>
      <PageHeader
        title="Hasil & Sertifikat"
        subtitle="Aksara Champion Desember 2026 · hasil diumumkan 1 hari setelah ujian"
      />

      <SubjectTabs
        results={{
          [myResult.subject]: <PublishedResult rows={rows} />,
        }}
      />
    </>
  );
}

function PublishedResult({ rows }: { rows: BoardRow[] }) {
  return (
    <>
      <section className="grid gap-5 xl:grid-cols-[2fr_1fr]">
        <ResultHero />
        <Card className="flex flex-col gap-3">
          <h2 className="text-base font-bold">Rincian per tingkat</h2>
          {breakdown.map((b) => {
            const pct = Math.round((b.correct / b.total) * 100);
            return (
              <div key={b.label} className="flex flex-col gap-1.5">
                <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[13px]">
                  <span className="font-semibold">{b.label}</span>
                  <span className="tabular font-bold">
                    {b.correct}/{b.total} benar · {b.points} poin
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${b.label}: ${b.correct} dari ${b.total} benar`}
                  aria-valuenow={b.correct}
                  aria-valuemin={0}
                  aria-valuemax={b.total}
                  className="h-2 rounded-full bg-brand-mist"
                >
                  <div className="h-2 rounded-full bg-brand-blue" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </Card>
      </section>

      <section className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
        <Leaderboard rows={rows} />

        <div className="grid min-w-0 gap-5 md:grid-cols-2 xl:grid-cols-1">
          <Card className="flex flex-col gap-3.5">
            <h2 className="text-[17px] font-bold">Sertifikat saya</h2>
            {certificates.map((c) => (
              <div
                key={c.title}
                className={cx(
                  "flex items-center gap-3 rounded-2xl border p-3.5",
                  c.highlight ? "border-brand-lime bg-brand-lime-soft" : "border-line",
                )}
              >
                <span
                  className={cx(
                    "flex size-11 flex-none items-center justify-center rounded-xl",
                    c.highlight ? "bg-brand-navy text-brand-lime" : "bg-brand-blue-soft text-brand-blue",
                  )}
                >
                  <Icon name="medal" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-bold">{c.title}</span>
                  <span className={cx("text-xs", c.highlight ? "text-ink" : "text-ink-muted")}>
                    {c.meta}
                  </span>
                </span>
                {/* DEMO: PDF dibuat on-the-fly. Produksi: PDF dari worker modul sertifikat. */}
                <a
                  href={c.href}
                  download
                  aria-label={`Unduh ${c.title}`}
                  className={cx(
                    "flex size-11 flex-none items-center justify-center rounded-xl transition",
                    c.highlight
                      ? "bg-brand-navy text-white hover:bg-[#1b1e33]"
                      : "border border-line text-ink hover:bg-canvas",
                  )}
                >
                  <Icon name="download" />
                </a>
              </div>
            ))}
            <span className="text-xs leading-normal text-ink-muted">
              Nomor sertifikat dan kode QR dapat diverifikasi di
              aksarachampions.com/verifikasi.
            </span>
          </Card>

          <div className="flex flex-col gap-3 rounded-3xl bg-brand-lime p-6 text-brand-navy">
            <span className="text-xs font-semibold tracking-[0.6px]">TAWARAN UNTUKMU</span>
            <span className="text-xl leading-snug font-semibold">
              Abadikan prestasimu dengan merchandise Aksara Champion
            </span>
            <div className="flex flex-wrap gap-2.5">
              <ButtonLink href="/merchandise" variant="navy">
                Lihat merchandise
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

function ResultHero() {
  return (
    <div className="bg-hero-gradient relative flex flex-col gap-[18px] overflow-hidden rounded-3xl p-6 text-white sm:p-7">
      <span aria-hidden="true" className="absolute -top-16 -right-10 size-56 rounded-full bg-white/12" />
      <Badge tone="lime" className="relative self-start font-semibold">
        <ShinyText text={myResult.award} color="#252943" shineColor="#7C8BFF" speed={2.4} />
      </Badge>
      <dl className="relative flex flex-wrap items-end gap-x-7 gap-y-4">
        <div className="flex flex-col">
          <dt className="text-[13px] font-semibold">Total poin</dt>
          <dd className="tabular text-5xl leading-none font-semibold sm:text-[56px]">
            <CountUp to={myResult.points} duration={1.4} />
          </dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-[13px] font-semibold">Peringkat</dt>
          <dd className="tabular text-[32px] leading-tight font-semibold">#{myResult.rank}</dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-[13px] font-semibold">Waktu pengerjaan</dt>
          <dd className="tabular text-[22px] leading-tight font-semibold">{myResult.duration}</dd>
        </div>
      </dl>
      <p className="relative text-sm font-medium">
        {myResult.subject} · {myResult.level} · diumumkan {myResult.announcedLabel}
      </p>
    </div>
  );
}

function Leaderboard({ rows }: { rows: BoardRow[] }) {
  const title = `Leaderboard nilai · ${myResult.subject} ${myResult.level}`;
  return (
    <Card className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-bold">{title}</h2>
        <span className="text-xs text-ink-muted">
          Nilai sama diurutkan dari waktu pengerjaan tercepat
        </span>
      </div>

      {/* HP: daftar kartu ringkas */}
      <ol className="flex flex-col gap-1 md:hidden" aria-label={title}>
        {rows.map((r) => (
          <li
            key={r.rank}
            aria-current={r.isMe ? "true" : undefined}
            className={cx(
              "flex items-center gap-3 rounded-2xl px-3 py-3",
              r.isMe ? "bg-brand-lime-soft" : "border-t border-line-soft first:border-t-0",
            )}
          >
            <span className="tabular w-7 flex-none text-center font-semibold">{r.rank}</span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-bold">{r.name}</span>
              <span className="truncate text-xs text-ink-muted">{r.school}</span>
            </span>
            <span className="flex flex-none flex-col items-end">
              <span className="tabular text-sm font-semibold">{r.points} poin</span>
              <span className="tabular text-xs text-ink-muted">{r.duration}</span>
            </span>
          </li>
        ))}
      </ol>

      {/* Tablet & desktop: tabel */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[520px] border-collapse text-sm">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="text-left text-xs text-ink-muted">
              <th scope="col" className="px-3 py-2.5 font-bold">Peringkat</th>
              <th scope="col" className="px-3 py-2.5 font-bold">Peserta</th>
              <th scope="col" className="px-3 py-2.5 text-right font-bold">Poin</th>
              <th scope="col" className="px-3 py-2.5 text-right font-bold">Waktu</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.rank}
                aria-current={r.isMe ? "true" : undefined}
                className={cx("border-t border-line-soft", r.isMe && "bg-brand-lime-soft")}
              >
                <td className="tabular p-3 font-semibold">{r.rank}</td>
                <th scope="row" className="p-3 text-left font-normal">
                  <span className="flex flex-col">
                    <span className="font-bold">{r.name}</span>
                    <span className="text-xs text-ink-muted">{r.school}</span>
                  </span>
                </th>
                <td className="tabular p-3 text-right font-semibold">{r.points}</td>
                <td className="tabular p-3 text-right">{r.duration}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
