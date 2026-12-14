"use client";

import Link from "next/link";
import { useId, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  markAllNotificationsRead,
  markNotificationRead,
  useMyNotifications,
} from "@/components/layout/use-my-notifications";
import { Icon, type IconName } from "@/components/ui/icon";
import { Button, Card, IconTile, cx } from "@/components/ui/primitives";

/* ---------- Waktu ---------- */

// "Sekarang" dibaca dari klien lewat useSyncExternalStore: saat SSR/hidrasi
// bernilai null sehingga yang dirender adalah tanggal absolut (identik di
// server dan klien), lalu diganti waktu relatif setelah hidrasi.
const MINUTE = 60_000;
const WIB_OFFSET = 7 * 60 * MINUTE;

function subscribeNow(cb: () => void) {
  const id = window.setInterval(cb, 30_000);
  return () => window.clearInterval(id);
}
const getNow = () => Math.floor(Date.now() / MINUTE) * MINUTE;
const getServerNow = () => null;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** Tanggal + jam WIB, diformat manual agar deterministik di semua runtime. */
function absoluteLabel(ms: number) {
  const d = new Date(ms + WIB_OFFSET);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${hh}.${mm} WIB`;
}

const wibDay = (ms: number) => new Date(ms + WIB_OFFSET).toISOString().slice(0, 10);

function relativeLabel(ms: number, now: number) {
  const diff = now - ms;
  if (diff < MINUTE) return "Baru saja";
  if (diff < 60 * MINUTE) return `${Math.floor(diff / MINUTE)} menit lalu`;
  if (wibDay(ms) === wibDay(now)) return `${Math.floor(diff / (60 * MINUTE))} jam lalu`;
  const days = Math.round(
    (Date.parse(wibDay(now)) - Date.parse(wibDay(ms))) / (24 * 60 * MINUTE),
  );
  if (days === 1) return "Kemarin";
  if (days < 7) return `${days} hari lalu`;
  return absoluteLabel(ms);
}

/* ---------- Tampilan ---------- */

type Item = { id: string; title: string; body: string; href: string | null; unread: boolean; ms: number };
type Tab = "semua" | "belum";

const tabs: { key: Tab; label: string }[] = [
  { key: "semua", label: "Semua" },
  { key: "belum", label: "Belum dibaca" },
];

function iconFor(href: string | null): IconName {
  if (!href) return "bell";
  if (href.startsWith("/pembayaran")) return "qr";
  if (href.startsWith("/sertifikat")) return "medal";
  if (href.startsWith("/kompetisi")) return "calendar";
  if (href.startsWith("/event")) return "card";
  if (href.startsWith("/loyalti")) return "star";
  if (href.startsWith("/pengumuman")) return "info";
  if (href.startsWith("/merchandise")) return "bag";
  if (href.startsWith("/hasil")) return "medal";
  return "bell";
}

export function NotificationCenter() {
  const reduce = useReducedMotion();
  const baseId = useId();
  const [tab, setTab] = useState<Tab>("semua");
  const { items: rows, unread: unreadCount, status } = useMyNotifications();
  const now = useSyncExternalStore(subscribeNow, getNow, getServerNow);

  const items: Item[] = rows.map((n) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    href: n.linkUrl,
    unread: !n.readAt,
    ms: Date.parse(n.createdAt),
  }));
  const shown = tab === "belum" ? items.filter((n) => n.unread) : items;

  // Pengelompokan butuh "sekarang"; sebelum hidrasi tampil satu daftar.
  const groups: { label: string | null; items: Item[] }[] =
    now === null
      ? [{ label: null, items: shown }]
      : [
          { label: "Hari ini", items: shown.filter((n) => wibDay(n.ms) === wibDay(now)) },
          { label: "Sebelumnya", items: shown.filter((n) => wibDay(n.ms) !== wibDay(now)) },
        ].filter((g) => g.items.length > 0);

  const timeText = (n: Item) =>
    n.ms === 0 ? "" : now === null ? absoluteLabel(n.ms) : relativeLabel(n.ms, now);

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = (index + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    setTab(tabs[next].key);
    document.getElementById(`${baseId}-tab-${next}`)?.focus();
  }

  return (
    <>
      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <IconTile tone={unreadCount > 0 ? "navy" : "gray"}>
            <Icon name="bell" />
          </IconTile>
          <div className="flex flex-col">
            <span className="text-base font-semibold tracking-tight" aria-live="polite">
              {status === "idle" || status === "loading"
                ? "Memuat notifikasi…"
                : unreadCount > 0
                  ? `${unreadCount} belum dibaca`
                  : items.length > 0
                    ? "Semua sudah dibaca"
                    : "Belum ada notifikasi"}
            </span>
            <span className="text-xs text-ink-muted">{items.length} notifikasi in-app</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="Filter notifikasi"
            className="inline-flex rounded-full border border-line bg-surface p-1"
          >
            {tabs.map((t, i) => {
              const active = t.key === tab;
              const count = t.key === "belum" ? unreadCount : items.length;
              return (
                <button
                  key={t.key}
                  id={`${baseId}-tab-${i}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`${baseId}-panel`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => setTab(t.key)}
                  onKeyDown={(e) => onTabKey(e, i)}
                  className={cx(
                    "relative flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-colors",
                    active ? "text-white" : "text-ink-muted hover:text-ink",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId={`${baseId}-pill`}
                      className="absolute inset-0 rounded-full bg-brand-navy"
                      transition={
                        reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }
                      }
                    />
                  )}
                  <span className="relative">{t.label}</span>
                  <span
                    className={cx(
                      "tabular relative rounded-full px-1.5 py-0.5 text-[11px] leading-none",
                      active ? "bg-white/15 text-white" : "bg-canvas text-ink-muted",
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
          {unreadCount > 0 && (
            <Button
              variant="outline"
              onClick={markAllNotificationsRead}
            >
              <Icon name="check" size={18} />
              Tandai semua dibaca
            </Button>
          )}
        </div>
      </Card>

      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${tabs.findIndex((t) => t.key === tab)}`}
        className="flex flex-col gap-6"
      >
        {shown.length === 0 && (status === "idle" || status === "loading") ? (
          <Card className="text-sm text-ink-muted">Memuat notifikasi…</Card>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-blue-soft text-brand-blue">
              <Icon name="bell" size={26} />
            </span>
            <p className="text-base font-semibold">
              {status === "error" ? "Notifikasi belum bisa dimuat" : "Tidak ada notifikasi"}
            </p>
            <p className="max-w-sm text-sm text-ink-muted">
              {status === "error"
                ? "Periksa koneksi internet lalu muat ulang halaman."
                : tab === "belum"
                ? "Semua notifikasi sudah kamu baca. Kabar baru akan muncul di sini."
                : "Kabar pendaftaran, jadwal, dan hasil ujian akan muncul di sini."}
            </p>
            {tab === "belum" && (
              <Button variant="outline" onClick={() => setTab("semua")}>
                Lihat semua notifikasi
              </Button>
            )}
          </div>
        ) : (
          groups.map((g) => (
            <section
              key={g.label ?? "semua"}
              aria-label={g.label ?? "Notifikasi"}
              className="flex flex-col gap-3"
            >
              {g.label && (
                <h2 className="px-1 text-sm font-semibold tracking-tight text-ink-muted">
                  {g.label}
                </h2>
              )}
              <Card className="p-2! sm:p-2!">
                <ul className="flex flex-col">
                  <AnimatePresence initial={false}>
                    {g.items.map((n) => (
                      <motion.li
                        key={n.id}
                        layout={!reduce}
                        initial={reduce ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={
                          reduce
                            ? { opacity: 0, transition: { duration: 0 } }
                            : { opacity: 0, height: 0 }
                        }
                        transition={{ duration: 0.22 }}
                        className="overflow-hidden"
                      >
                        <NotificationRow
                          n={n}
                          time={timeText(n)}
                          onMark={() => markNotificationRead(n.id)}
                        />
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              </Card>
            </section>
          ))
        )}
      </div>

    </>
  );
}

function NotificationRow({
  n,
  time,
  onMark,
}: {
  n: Item;
  time: string;
  onMark: () => void;
}) {
  return (
    <div
      className={cx(
        "flex items-center gap-2 rounded-[20px] p-1 transition-colors",
        n.unread && "bg-brand-blue-soft/40",
      )}
    >
      <Link
        href={n.href ?? "/notifikasi"}
        onClick={onMark}
        className="group flex min-h-11 min-w-0 flex-1 items-start gap-3 rounded-2xl p-3 transition hover:bg-canvas"
      >
        <span className="relative flex-none">
          <IconTile tone={n.unread ? "blue" : "gray"}>
            <Icon name={iconFor(n.href)} />
          </IconTile>
          {n.unread && (
            <span className="absolute -top-0.5 -right-0.5 box-content size-2.5 rounded-full border-2 border-white bg-brand-blue" />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className={cx("text-sm", n.unread ? "font-semibold" : "font-medium")}>
              {n.title}
            </span>
            {n.unread && <span className="sr-only">(belum dibaca)</span>}
          </span>
          <span className="text-[13px] leading-relaxed text-ink-muted">{n.body}</span>
          <span className="flex items-center gap-1 pt-0.5 text-xs text-ink-muted">
            <Icon name="clock" size={12} />
            {time}
            <span aria-hidden="true" className="mx-1">
              ·
            </span>
            <span className="font-semibold text-brand-blue-deep group-hover:underline">
              Buka
            </span>
          </span>
        </span>
      </Link>
      {n.unread ? (
        <button
          type="button"
          onClick={onMark}
          aria-label={`Tandai "${n.title}" sudah dibaca`}
          title="Tandai sudah dibaca"
          className="flex size-11 flex-none items-center justify-center rounded-full text-ink-muted transition hover:bg-surface hover:text-brand-blue-deep active:scale-95"
        >
          <Icon name="check" size={18} />
        </button>
      ) : (
        <span className="hidden flex-none pr-3 text-xs text-ink-muted sm:block">Dibaca</span>
      )}
    </div>
  );
}
