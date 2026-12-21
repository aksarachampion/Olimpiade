import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { Card, cx } from "@/components/ui/primitives";
import { getAdminWhatsAppHref } from "@/lib/admin-whatsapp";
import CountUp from "@/components/reactbits/CountUp";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { getSetting } from "@/server/lib/settings";
import { getLoyaltyLeaderboard } from "@/server/modules/loyalty/leaderboard";
import { getBalance, listHistory } from "@/server/modules/loyalty/service";

export const metadata: Metadata = { title: "Loyalti Poin" };

const formatNumber = (n: number) => new Intl.NumberFormat("id-ID").format(n);
const formatDate = (d: Date) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" }).format(d);

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

type BoardRow = { rank: number; name: string; points: number; isMe: boolean };

export default async function LoyaltiPage() {
  await requireParticipant();
  const user = await getCurrentActor();
  if (!user) redirect("/login");
  const whatsappHref = getAdminWhatsAppHref();
  const [balance, history, board, perExam, vipInitial] = await Promise.all([
    getBalance(user.id),
    listHistory(user.id, 20),
    getLoyaltyLeaderboard(user.id, 10),
    getSetting("loyalty.points_per_exam"),
    getSetting("vip.initial_loyalty_points"),
  ]);
  const [goldPoints, silverPoints, bronzePoints] = await Promise.all([
    getSetting("loyalty.points_per_gold_medal"),
    getSetting("loyalty.points_per_silver_medal"),
    getSetting("loyalty.points_per_bronze_medal"),
  ]);

  // Hanya cara perolehan poin yang benar-benar dicatat sistem, dengan besaran dari pengaturan.
  const waysToEarn = [
    ...(perExam > 0 ? [`Menyelesaikan ujian: +${formatNumber(perExam)} poin untuk setiap mapel`] : []),
    ...(vipInitial > 0 ? [`Pendaftaran VIP diaktifkan: +${formatNumber(vipInitial)} poin setiap mendaftar event lewat jalur VIP`] : []),
    ...(goldPoints > 0 ? [`Medali emas: +${formatNumber(goldPoints)} poin`] : []),
    ...(silverPoints > 0 ? [`Medali perak: +${formatNumber(silverPoints)} poin`] : []),
    ...(bronzePoints > 0 ? [`Medali perunggu: +${formatNumber(bronzePoints)} poin`] : []),
    "Poin tambahan dari panitia untuk kegiatan tertentu akan tercatat di riwayat poin.",
  ];

  return (
    <>
      <PageHeader
        title="Loyalti Poin"
        subtitle="Peringkat loyalti terpisah dari peringkat nilai ujian."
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
                <CountUp to={balance} separator="." duration={1.6} />
              </dd>
            </div>
            {board.me && (
              <div className="flex flex-col">
                <dt className="text-[13px] text-brand-mist">Peringkat loyalti</dt>
                <dd className="tabular text-[28px] leading-tight font-semibold">#{board.me.rank}</dd>
              </div>
            )}
          </dl>
          <span className="relative text-[13px] text-brand-mist">
            {board.me
              ? `Dari ${formatNumber(board.totalRanked)} peserta yang memiliki poin`
              : "Kumpulkan poin untuk masuk peringkat loyalti"}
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
        </Card>
      </section>

      <section className="grid items-start gap-5 lg:grid-cols-[2fr_1fr]">
        <Card className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold">Leaderboard loyalti</h2>
            <span className="text-xs font-semibold text-ink-muted">
              {formatNumber(board.totalRanked)} peserta
            </span>
          </div>
          {board.top.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-muted">Belum ada peserta yang memiliki poin.</p>
          ) : (
            <>
              <ol aria-label={`Leaderboard loyalti, ${board.top.length} teratas`} className="flex flex-col gap-1">
                {board.top.map((r, i) => (
                  <LoyaltyItem key={`${r.rank}-${i}`} row={r} />
                ))}
              </ol>
              {board.me && !board.meInTop && (
                <>
                  <div aria-hidden="true" className="px-3 text-center text-sm font-bold text-ink-muted">
                    ⋯
                  </div>
                  <ol aria-label="Posisi kamu di leaderboard loyalti" className="flex flex-col gap-1">
                    <LoyaltyItem row={board.me} />
                  </ol>
                </>
              )}
            </>
          )}
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="text-[17px] font-bold">Riwayat poin</h2>
          {history.length === 0 ? (
            <p className="text-sm text-ink-muted">Belum ada riwayat poin.</p>
          ) : (
            <ul>
              {history.map((h) => (
                <li
                  key={String(h.id)}
                  className="flex items-center justify-between gap-3 border-t border-line-soft py-2.5"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="text-sm font-semibold">{h.reason}</span>
                    <span className="text-xs text-ink-muted">{formatDate(h.createdAt)}</span>
                  </span>
                  <span
                    className={cx(
                      "tabular flex-none text-sm font-semibold",
                      h.delta >= 0 ? "text-success" : "text-danger",
                    )}
                  >
                    {h.delta >= 0 ? "+" : "−"}
                    {formatNumber(Math.abs(h.delta))}
                  </span>
                </li>
              ))}
            </ul>
          )}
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

function LoyaltyItem({ row }: { row: BoardRow }) {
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
        className="flex size-9 flex-none items-center justify-center rounded-full bg-brand-blue-soft text-[13px] font-semibold text-brand-blue-deep dark:text-ink"
      >
        {initialsOf(row.name)}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-bold">
        {row.name}
        {row.isMe ? " (kamu)" : ""}
      </span>
      <span className="tabular flex-none font-semibold">{formatNumber(row.points)}</span>
    </li>
  );
}
