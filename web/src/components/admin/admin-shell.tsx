"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { ThemeLogo } from "@/components/brand/theme-logo";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { adminNavGroups, type AdminNavGroup } from "@/lib/navigation";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/components/ui/primitives";
import { logout } from "@/server/auth/actions";
import { AccountMenu } from "@/components/layout/page-header";
import { ThemeToggle } from "@/components/theme-toggle";
import { roleLabel, useSessionUser } from "@/components/layout/session-user";
import { ToastProvider } from "./kit";

/**
 * Shell panel admin (FSD D.4) — terpisah dari area peserta:
 * sidebar navy berkelompok (bisa diciutkan), top bar gelap, laci di HP.
 */

// "/admin" hanya aktif persis di dashboard; halaman lain pakai awalan,
// kecuali ada menu lain yang lebih spesifik (mis. /admin/pendaftaran/bukti).
const matches = (pathname: string, href: string) =>
  href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(href + "/");
const allHrefs = adminNavGroups.flatMap((g) => g.items.map((i) => i.href));
const isActive = (pathname: string, href: string) =>
  matches(pathname, href) && !allHrefs.some((other) => other.length > href.length && other.startsWith(href + "/") && matches(pathname, other));

function NavPendingDot() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={cx(
        "relative ml-auto size-1.5 flex-none rounded-full bg-brand-lime transition-opacity duration-150",
        pending ? "animate-pulse opacity-100" : "opacity-0",
      )}
    />
  );
}

function useGroups(): AdminNavGroup[] {
  const user = useSessionUser();
  return useMemo(() => {
    const isSuper = user.role === "SUPER_ADMIN";
    const isStaff = isSuper || user.role === "ADMIN";
    return adminNavGroups
      .map((g) => ({ ...g, items: g.items.filter((i) => (isSuper || !i.superOnly) && (isStaff || !i.staffOnly)) }))
      .filter((g) => g.items.length > 0);
  }, [user.role]);
}

function AdminNavList({
  collapsed = false,
  onNavigate,
  pillId,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
  pillId: string;
}) {
  const pathname = usePathname();
  const groups = useGroups();
  const reduce = useReducedMotion();
  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-0.5">
          {collapsed ? (
            <span aria-hidden className="mx-auto mb-1 h-px w-6 bg-white/15" />
          ) : (
            <span className="px-3 pb-1 text-[11px] font-semibold tracking-[0.08em] text-white/45 uppercase">
              {g.title}
            </span>
          )}
          {g.items.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                aria-label={collapsed ? item.label : undefined}
                title={collapsed ? item.label : undefined}
                className={cx(
                  "relative flex min-h-11 items-center gap-3 rounded-2xl text-sm font-medium transition-colors",
                  collapsed ? "mx-auto size-12 justify-center" : "px-3",
                  active ? "text-brand-navy" : "text-white/70 hover:bg-white/8 hover:text-white",
                )}
              >
                {active && (
                  <motion.span
                    layoutId={pillId}
                    className="absolute inset-0 rounded-2xl bg-brand-lime"
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 36 }}
                  />
                )}
                <Icon name={item.icon} size={20} className="relative flex-none" />
                {!collapsed && <span className="relative truncate">{item.label}</span>}
                {!collapsed && !item.superOnly && <NavPendingDot />}
                {!collapsed && item.superOnly && (
                  <span
                    className={cx(
                      "relative ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                      active ? "bg-brand-navy/10" : "bg-white/10 text-white/60",
                    )}
                  >
                    SA
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Brand({ showText = true }: { showText?: boolean }) {
  return (
    <Link href="/admin" className="flex min-w-0 items-center gap-2.5" aria-label="Panel Admin, ke Dashboard">
      <ThemeLogo framed className="size-10 flex-none" />
      {showText && (
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-[15px] font-semibold tracking-tight">Panel Admin</span>
          <span className="truncate text-xs text-white/55">Aksara Champion</span>
        </span>
      )}
    </Link>
  );
}

function UserFoot({ compact = false }: { compact?: boolean }) {
  const user = useSessionUser();
  return (
    <div className={cx("flex items-center gap-3", compact ? "justify-center" : "rounded-3xl bg-white/6 p-2 pl-2.5")}>
      {!compact && (
        <>
          <span className="flex size-10 flex-none items-center justify-center rounded-full bg-brand-blue text-sm font-semibold">
            {user.initials}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-semibold">{user.name}</span>
            <span className="truncate text-xs text-white/55">{roleLabel[user.role]}</span>
          </span>
        </>
      )}
      <form action={logout}>
        <button
          type="submit"
          aria-label="Keluar"
          title="Keluar"
          className="flex size-11 items-center justify-center rounded-full text-white/70 transition hover:bg-danger/25 hover:text-white"
        >
          <Icon name="logout" size={20} />
        </button>
      </form>
    </div>
  );
}

/** Ringkasan event untuk bar atas (dibaca dari database di layout). */
export type ShellEvent = { name: string; state: "open" | "upcoming" | "none"; extra: number };
/** Tugas admin yang menunggu, dihitung dari database di layout admin. */
export type ShellTask = { label: string; count: number; href: string };

function AdminTaskBell({ tasks }: { tasks: ShellTask[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pending = tasks.filter((t) => t.count > 0);
  const total = pending.reduce((s, t) => s + t.count, 0);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={total ? `${total} tugas menunggu` : "Tidak ada tugas menunggu"} aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="relative flex size-11 items-center justify-center rounded-full bg-white text-brand-navy active:scale-95">
        <Icon name="bell" size={20} />
        {total > 0 && <span className="absolute -top-0.5 -right-0.5 flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white">{total > 99 ? "99+" : total}</span>}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 rounded-3xl bg-surface p-2 text-ink shadow-[0_18px_48px_rgba(22,25,48,0.22)]" role="dialog" aria-label="Tugas menunggu">
          <p className="px-3 pt-2 pb-1 text-sm font-semibold">Perlu tindakan</p>
          {pending.length === 0 ? (
            <p className="flex items-center gap-2 px-3 py-4 text-sm text-ink-muted"><Icon name="check" size={16} className="text-success" />Semua beres, tidak ada antrean.</p>
          ) : pending.map((t) => (
            <Link key={t.href + t.label} href={t.href} onClick={() => setOpen(false)} className="flex items-center justify-between gap-3 rounded-2xl px-3 py-3 text-sm hover:bg-canvas">
              <span>{t.label}</span><span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-bold text-warning">{t.count}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminShell({ children, activeEvent, tasks = [] }: { children: ReactNode; activeEvent?: ShellEvent; tasks?: ShellTask[] }) {
  const user = useSessionUser();
  const reduce = useReducedMotion();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const closeDrawer = useCallback(() => setDrawer(false), []);

  useEffect(() => {
    if (!drawer) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeDrawer();
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
    };
  }, [drawer, closeDrawer]);

  return (
    <ToastProvider>
      <div className="flex min-h-screen w-full gap-4 bg-canvas p-2 sm:p-3 lg:gap-5">
        {/* Sidebar desktop */}
        <motion.aside
          aria-label="Menu admin"
          initial={false}
          animate={{ width: collapsed ? 88 : 272 }}
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 360, damping: 38 }}
          className="sticky top-3 hidden h-[calc(100dvh-24px)] flex-none flex-col overflow-hidden rounded-[32px] bg-brand-navy text-white shadow-[0_20px_50px_rgba(22,25,48,0.3)] lg:flex"
        >
          <div className={cx("flex items-center gap-2 p-4 pb-3", collapsed ? "flex-col" : "justify-between")}>
            <Brand showText={!collapsed} />
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Lebarkan sidebar" : "Ciutkan sidebar"}
              className="flex size-10 flex-none items-center justify-center rounded-full bg-white/10 transition hover:bg-white/15 active:scale-95"
            >
              <motion.span animate={{ rotate: collapsed ? 0 : 180 }} className="flex">
                <Icon name="chevronRight" size={18} />
              </motion.span>
            </button>
          </div>
          <nav
            aria-label="Navigasi admin"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 [scrollbar-color:rgba(255,255,255,.2)_transparent] [scrollbar-width:thin]"
          >
            <AdminNavList collapsed={collapsed} pillId="admin-pill" />
          </nav>
          <div className="flex-none border-t border-white/10 p-3">
            <UserFoot compact={collapsed} />
          </div>
        </motion.aside>

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {/* Top bar */}
          <header className="sticky top-2 z-40 sm:top-3">
            <div className="flex h-16 items-center justify-between gap-3 rounded-full bg-brand-navy py-2 pr-2 pl-2 text-white shadow-[0_12px_36px_rgba(22,25,48,0.25)] sm:pr-3 sm:pl-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  aria-label="Buka menu admin"
                  aria-expanded={drawer}
                  onClick={() => setDrawer(true)}
                  className="flex size-11 flex-none items-center justify-center rounded-full bg-white/10 active:scale-95 lg:hidden"
                >
                  <Icon name="menu" size={20} />
                </button>
                <span className={cx("hidden size-2 rounded-full sm:block", activeEvent?.state === "open" ? "bg-success" : activeEvent?.state === "upcoming" ? "bg-warning" : "bg-white/40")} aria-hidden />
                <Link href="/admin/event" className="truncate text-sm hover:underline">
                  <span className="font-semibold">{activeEvent && activeEvent.state !== "none" ? activeEvent.name : "Belum ada event aktif"}</span>
                  <span className="hidden text-white/60 md:inline">
                    {activeEvent?.state === "open" ? " · Pendaftaran dibuka" : activeEvent?.state === "upcoming" ? " · Segera dibuka" : " · Buat atau terbitkan event"}
                    {activeEvent && activeEvent.extra > 0 ? ` · +${activeEvent.extra} event lain` : ""}
                    {" · "}{roleLabel[user.role]}
                  </span>
                </Link>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <div className="text-ink">
                  <ThemeToggle />
                </div>
                <AdminTaskBell tasks={tasks} />
                <div className="rounded-full bg-white text-ink">
                  <AccountMenu variant="admin" />
                </div>
              </div>
            </div>
          </header>

          <main className="flex min-w-0 flex-1 flex-col gap-6 px-1 pb-6">{children}</main>
        </div>

        {/* Laci HP/tablet */}
        <AnimatePresence>
          {drawer && (
            <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu admin">
              <motion.button
                type="button"
                aria-label="Tutup menu"
                className="absolute inset-0 bg-brand-navy/40 backdrop-blur-sm"
                onClick={closeDrawer}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              />
              <motion.div
                initial={{ x: "-105%" }}
                animate={{ x: 0 }}
                exit={{ x: "-105%" }}
                transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 40 }}
                className="absolute inset-y-2 left-2 flex w-[min(320px,calc(100vw-16px))] flex-col overflow-hidden rounded-[32px] bg-brand-navy text-white shadow-2xl"
              >
                <div className="flex items-center justify-between p-4 pb-3">
                  <Brand />
                  <button
                    type="button"
                    aria-label="Tutup menu"
                    onClick={closeDrawer}
                    className="flex size-11 items-center justify-center rounded-full bg-white/10"
                  >
                    <Icon name="close" size={20} />
                  </button>
                </div>
                <nav aria-label="Navigasi admin" className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
                  <AdminNavList onNavigate={closeDrawer} pillId="admin-drawer-pill" />
                </nav>
                <div className="flex-none border-t border-white/10 p-3">
                  <UserFoot />
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </ToastProvider>
  );
}
