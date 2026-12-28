"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Icon } from "@/components/ui/icon";
import { usePopIn } from "@/components/motion/use-pop-in";
import { logout } from "@/server/auth/actions";
import { searchItems } from "@/lib/search-index";
import {
  markAllNotificationsRead,
  markNotificationRead,
  useMyNotifications,
} from "./use-my-notifications";
import { roleLabel, useSessionUser } from "./session-user";

/**
 * Judul halaman bergaya Apple: tombol kembali bulat + judul besar ringan.
 * Pencarian, notifikasi, dan menu akun kini berada di navbar atas (AppTopBar).
 * Prop showSearch dipertahankan untuk kompatibilitas dan tidak lagi dipakai.
 */
export function PageHeader({
  title,
  subtitle,
  showBack = true,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  showSearch?: boolean;
  /** Sembunyikan di halaman utama (Beranda / Ringkasan admin). */
  showBack?: boolean;
  children?: ReactNode;
}) {
  const router = useRouter();
  return (
    <header className="relative z-10 flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3 sm:gap-4">
        {showBack && (
          <button
            type="button"
            aria-label="Kembali"
            onClick={() => router.back()}
            className="flex size-11 flex-none items-center justify-center rounded-full border border-black/[0.06] bg-surface text-ink transition hover:bg-canvas hover:shadow-sm dark:border-white/10 active:scale-95"
          >
            <Icon name="chevronLeft" size={20} />
          </button>
        )}
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="truncate text-[26px] leading-tight font-semibold tracking-[-0.02em] sm:text-[32px]">
            {title}
          </h1>
          {subtitle && <p className="text-sm text-ink-muted">{subtitle}</p>}
        </div>
      </div>
      {children && (
        <div className="flex flex-wrap items-center gap-2.5">{children}</div>
      )}
    </header>
  );
}

/** Tutup panel saat klik di luar atau menekan Escape. */
function useDismiss(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
) {
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [ref, open, close]);
}

const panelClass =
  "absolute top-[54px] right-0 z-50 rounded-3xl border border-black/[0.06] bg-surface/95 p-2 shadow-[0_24px_60px_rgba(37,41,67,0.16)] backdrop-blur-xl";

/* ---------- Pencarian ---------- */

export function SearchBox() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const results = searchItems(query);
  const showPanel = open && query.trim().length > 0;

  usePopIn(panelRef, showPanel);
  useDismiss(wrapRef, open, () => setOpen(false));

  const go = (href: string) => {
    setOpen(false);
    setQuery("");
    router.push(href);
  };

  return (
    <div ref={wrapRef} className="relative hidden md:block">
      {/* Pil melebar halus saat fokus; cincin fokus ada di pil, bukan di input di dalamnya. */}
      <label className="flex h-11 w-[230px] items-center gap-2 rounded-full border border-transparent bg-canvas px-4 text-ink-muted transition-[width,background-color,border-color,box-shadow] duration-300 ease-out focus-within:border-brand-blue/40 focus-within:bg-surface focus-within:text-ink focus-within:shadow-[0_0_0_4px_rgba(58,78,251,0.14)] md:focus-within:w-[300px] lg:focus-within:w-[420px] motion-reduce:transition-none">
        <Icon name="search" size={18} />
        <span className="sr-only">Cari</span>
        <input
          type="search"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          placeholder="Cari menu, mis. pembayaran"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && results[active]) {
              e.preventDefault();
              go(results[active].href);
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none! placeholder:text-ink-muted [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      {showPanel && (
        <ul
          ref={panelRef}
          id={listId}
          role="listbox"
          className={panelClass + " left-0 w-[300px]"}
        >
          {results.length === 0 ? (
            <li className="px-3 py-3 text-sm text-ink-muted">
              Tidak ada hasil untuk &ldquo;{query}&rdquo;.
            </li>
          ) : (
            results.map((r, i) => (
              <li
                key={r.label + r.href}
                role="option"
                aria-selected={i === active}
              >
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(r.href)}
                  className={
                    "flex min-h-11 w-full flex-col items-start rounded-xl px-3 py-2 text-left " +
                    (i === active ? "bg-canvas" : "")
                  }
                >
                  <span className="text-sm font-bold">{r.label}</span>
                  <span className="text-xs text-ink-muted">{r.hint}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/* ---------- Notifikasi ---------- */

const fmtNotifTime = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Jakarta",
});

/** Lonceng notifikasi in-app (data nyata dari /api/notifications). */
export function NotificationBell({
  viewAllHref: viewAllProp,
}: {
  /** @deprecated Diabaikan: notifikasi selalu dibaca dari database. */
  initial?: unknown;
  /** Tautan "Lihat semua"; default /notifikasi untuk peserta, tidak ada untuk staf. */
  viewAllHref?: string | null;
} = {}) {
  const { role } = useSessionUser();
  const viewAllHref = viewAllProp !== undefined ? viewAllProp : role === "PARTICIPANT" ? "/notifikasi" : null;
  const [open, setOpen] = useState(false);
  const { items, unread, status } = useMyNotifications();
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const shown = items.slice(0, 8);

  usePopIn(panelRef, open);
  useDismiss(ref, open, () => setOpen(false));

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={`Notifikasi, ${unread} belum dibaca`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="relative flex size-11 items-center justify-center rounded-full border border-black/[0.07] bg-surface transition hover:bg-canvas active:scale-95"
      >
        <Icon name="bell" />
        {unread > 0 && (
          <span className="absolute top-2 right-2.5 box-content size-2 rounded-full border-2 border-white bg-danger" />
        )}
      </button>
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Notifikasi"
          className={panelClass + " w-[min(320px,calc(100vw-32px))]"}
        >
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <span className="text-[15px] font-bold">Notifikasi</span>
            {unread > 0 ? (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="min-h-9 rounded-lg px-2 text-xs font-bold text-brand-blue-deep hover:bg-canvas"
              >
                Tandai semua dibaca
              </button>
            ) : items.length > 0 ? (
              <span className="text-xs text-ink-muted">Semua sudah dibaca</span>
            ) : null}
          </div>
          {shown.length === 0 ? (
            <p className="px-3 pt-1 pb-4 text-sm text-ink-muted">
              {status === "error"
                ? "Notifikasi belum bisa dimuat. Coba lagi nanti."
                : status === "ready"
                  ? "Belum ada notifikasi."
                  : "Memuat notifikasi…"}
            </p>
          ) : (
            <div className="flex max-h-[60vh] flex-col overflow-y-auto">
              {shown.map((n) => (
                <Link
                  key={n.id}
                  href={n.linkUrl || viewAllHref || "#"}
                  onClick={() => {
                    markNotificationRead(n.id);
                    setOpen(false);
                  }}
                  className={
                    "flex w-full gap-3 rounded-xl p-3 text-left transition hover:bg-canvas " +
                    (!n.readAt ? "bg-canvas/60" : "")
                  }
                >
                  <span
                    className={
                      "mt-1.5 size-2 flex-none rounded-full " +
                      (!n.readAt ? "bg-brand-blue" : "bg-brand-mist")
                    }
                  />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-[13px] font-bold">{n.title}</span>
                    <span className="text-xs text-ink-muted">{n.body}</span>
                    <span className="text-[11px] text-ink-muted">
                      {fmtNotifTime.format(new Date(n.createdAt)).replace(":", ".")} WIB
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          )}
          {viewAllHref && (
            <Link
              href={viewAllHref}
              onClick={() => setOpen(false)}
              className="mt-1 flex min-h-10 items-center justify-center rounded-xl border-t border-line-soft text-xs font-bold text-brand-blue-deep hover:bg-canvas"
            >
              Lihat semua notifikasi
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Menu akun ---------- */

export function AccountMenu({
  variant = "peserta",
}: { variant?: "peserta" | "admin" } = {}) {
  const user = useSessionUser();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  usePopIn(panelRef, open);
  useDismiss(ref, open, () => setOpen(false));

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={`Menu akun ${user.name}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-11 items-center gap-1.5 rounded-full pr-2 pl-0 transition hover:bg-canvas"
      >
        <span className="flex size-11 items-center justify-center rounded-full bg-brand-blue-soft text-sm font-bold text-brand-blue-deep">
          {user.initials}
        </span>
        <Icon
          name="chevronRight"
          size={16}
          className="hidden rotate-90 text-ink-muted sm:block"
        />
      </button>
      {open && (
        <div
          ref={panelRef}
          role="menu"
          aria-label="Menu akun"
          className={panelClass + " w-64"}
        >
          <div className="flex flex-col gap-0.5 border-b border-line-soft px-3 pt-2 pb-3">
            <span className="truncate text-sm font-bold">{user.name}</span>
            <span className="truncate text-xs text-ink-muted">
              {user.email}
            </span>
            <span className="mt-1 self-start rounded-full bg-brand-lime px-2 py-0.5 text-[11px] font-bold text-brand-navy">
              {roleLabel[user.role]}
            </span>
          </div>
          <div className="flex flex-col pt-1.5">
            {variant === "admin" ? (
              <>
                <MenuLink href="/admin" icon="home" onPick={() => setOpen(false)}>
                  Ringkasan
                </MenuLink>
                <MenuLink href="/admin/akun" icon="lock" onPick={() => setOpen(false)}>
                  Akun saya
                </MenuLink>
              </>
            ) : (
              <>
                <MenuLink
                  href="/kompetisi"
                  icon="clipboard"
                  onPick={() => setOpen(false)}
                >
                  Kompetisi Saya
                </MenuLink>
                <MenuLink
                  href="/sertifikat"
                  icon="medal"
                  onPick={() => setOpen(false)}
                >
                  Sertifikat saya
                </MenuLink>
                <MenuLink href="/profil" icon="user" onPick={() => setOpen(false)}>
                  Profil
                </MenuLink>
                <MenuLink href="/pengaturan" icon="lock" onPick={() => setOpen(false)}>
                  Pengaturan akun
                </MenuLink>
              </>
            )}
            <form action={logout}>
              <button
                type="submit"
                role="menuitem"
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-danger hover:bg-danger-soft"
              >
                <Icon name="logout" size={18} />
                Keluar
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function MenuLink({
  href,
  icon,
  onPick,
  children,
}: {
  href: string;
  icon: "clipboard" | "medal" | "star" | "home" | "user" | "lock";
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      role="menuitem"
      onClick={onPick}
      className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold hover:bg-canvas"
    >
      <Icon name={icon} size={18} className="text-ink-muted" />
      {children}
    </Link>
  );
}
