import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Card, cx } from "@/components/ui/primitives";
import { formatNumber } from "@/lib/sample-data";
import { getAdminWhatsAppHref } from "@/lib/admin-whatsapp";
import CountUp from "@/components/reactbits/CountUp";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import {
  loyaltyAroundMe,
  loyaltySummary,
  loyaltyTop,
  pointHistory,
  waysToEarn,
  type LoyaltyRow,
} from "@/lib/sample/loyalti";
import { requireParticipant } from "@/server/auth/session";

export const metadata: Metadata = { title: "Loyalti Poin" };

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export default async function LoyaltiPage() {
  const user = await requireParticipant();
  const whatsappHref = getAdminWhatsAppHref();
  const around = loyaltyAroundMe.map((r) =>
    r.isMe ? { ...r, name: `${user.name} (kamu)` } : r,
  );
  const participants = formatNumber(loyaltySummary.totalParticipants);

  return (
    <>
      <PageHeader
        title="Loyalti Poin"
        subtitle="Peringkat loyalti terpisah dari peringkat nilai ujian. Mekanisme perolehan poin masih ditetapkan panitia."
      />

      <section className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <SpotlightCard
          theme="dark"
          spotlightColor="rgba(227, 255, 59, 0.55)"
          style={{ "--spotlight-card-surface": "#252943" } as React.CSSProperties}
          className="flex flex-col gap-4 p-6! text-white sm:p-7!"
        >
          <span
            aria-hidden="true"
            className="absolute -top-12 -right-12 size-50 rounded-full bg-brand-lime opacity-[0.18]"
          />
          <span className="relative text-[13px] font-semibold text-brand-mist">Poin saya</span>
          <dl className="relative flex flex-wrap items-end gap-x-7 gap-y-3">
            <div>
              <dt className="sr-only">Total poin</dt>
              <dd className="tabular text-5xl leading-none font-semibold text-brand-lime sm:text-[56px]">
                <CountUp to={loyaltySummary.points} separator="." duration={1.6} />
              </dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-[13px] text-brand-mist">Peringkat loyalti</dt>
              <dd className="tabular text-[28px] leading-tight font-semibold">
                #{loyaltySummary.rank}
              </dd>
            </div>
          </dl>
          <span className="relative text-[13px] text-brand-mist">
            Dari {participants} peserta · diperbarui langsung
          </span>
        </SpotlightCard>

        <Card className="flex flex-col gap-3">
          <h2 className="text-base font-bold">Cara dapat poin</h2>
          <ul className="flex flex-col gap-3">
            {waysToEarn.map((w) => (
              <li key={w} className="flex items-start gap-2.5 text-[13px] leading-normal">
                <span className="mt-1.5 size-2 flex-none rounded-full bg-brand-blue" />
                {w}
              </li>
            ))}
          </ul>
          <span className="mt-auto text-xs text-ink-muted">
            Pemenang loyalti diumumkan di Instagram @aksarachampion.
          </span>
        </Card>
      </section>

      <section className="grid items-start gap-5 lg:grid-cols-[2fr_1fr]">
        <Card className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold">Leaderboard loyalti</h2>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold">
              <span className="size-2 rounded-full bg-success" aria-hidden="true" />
              Live · {participants} peserta
            </span>
          </div>
          <ol aria-label="Leaderboard loyalti, 3 teratas" className="flex flex-col gap-1">
            {loyaltyTop.map((r) => (
              <LoyaltyItem key={r.rank} row={r} />
            ))}
          </ol>
          <div aria-hidden="true" className="px-3 text-center text-sm font-bold text-ink-muted">
            ⋯
          </div>
          <ol aria-label="Posisi kamu di leaderboard loyalti" className="flex flex-col gap-1">
            {around.map((r) => (
              <LoyaltyItem key={r.rank} row={r} />
            ))}
          </ol>
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="text-[17px] font-bold">Riwayat poin</h2>
          <ul>
            {pointHistory.map((h) => (
              <li
                key={h.what}
                className="flex items-center justify-between gap-3 border-t border-line-soft py-2.5"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-semibold">{h.what}</span>
                  <span className="text-xs text-ink-muted">{h.when}</span>
                </span>
                <span className="tabular flex-none text-sm font-semibold text-success">
                  +{formatNumber(h.points)}
                </span>
              </li>
            ))}
          </ul>
          {whatsappHref ? (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line text-sm font-bold transition hover:bg-canvas"
            >
              <Icon name="chat" size={18} />
              Tanya poin via WhatsApp
            </a>
          ) : (
            <span className="mt-1 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line px-3 text-sm text-ink-muted" aria-disabled="true">
              <Icon name="chat" size={18} />
              Kontak admin belum dikonfigurasi
            </span>
          )}
        </Card>
      </section>
    </>
  );
}

function LoyaltyItem({ row }: { row: LoyaltyRow }) {
  return (
    <li
      aria-current={row.isMe ? "true" : undefined}
      className={cx(
        "flex items-center gap-3 rounded-2xl px-3 py-2.5",
        row.isMe && "bg-brand-lime-soft",
      )}
    >
      <span className="tabular w-8 flex-none font-semibold">{row.rank}</span>
      <span
        aria-hidden="true"
        className="flex size-9 flex-none items-center justify-center rounded-full bg-brand-mist text-[13px] font-semibold"
      >
        {initialsOf(row.name)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-bold">{row.name}</span>
        <span className="truncate text-xs text-ink-muted">{row.school}</span>
      </span>
      <span className="tabular flex-none font-semibold">{formatNumber(row.points)}</span>
    </li>
  );
}
