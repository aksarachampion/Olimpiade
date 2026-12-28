"use client";

/**
 * Kit komponen panel admin (FSD D.4). Semua halaman admin memakai ini agar
 * tampilan dan perilaku seragam. DATA DEMO — belum tersambung ke API.
 */

import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Icon, type IconName } from "@/components/ui/icon";
import { cx } from "@/components/ui/primitives";

/* ================================================================== */
/* Toast                                                              */
/* ================================================================== */

type ToastTone = "success" | "info" | "warning" | "danger";
type ToastItem = { id: number; text: string; tone: ToastTone };
const ToastCtx = createContext<(text: string, tone?: ToastTone) => void>(() => {});

/** Pasang sekali di AdminShell. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const push = useCallback((text: string, tone: ToastTone = "success") => {
    seq.current += 1;
    const id = seq.current;
    setItems((l) => [...l, { id, text, tone }]);
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), 3200);
  }, []);
  const toneClass: Record<ToastTone, string> = {
    success: "bg-brand-navy text-white",
    info: "bg-brand-blue text-white",
    warning: "bg-warning text-white",
    danger: "bg-danger text-white",
  };
  const toneIcon: Record<ToastTone, IconName> = {
    success: "check",
    info: "info",
    warning: "warning",
    danger: "warning",
  };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-3 bottom-3 z-[70] flex w-[min(380px,calc(100vw-24px))] flex-col gap-2"
      >
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className={cx(
                "pointer-events-auto flex items-start gap-3 rounded-2xl px-4 py-3 text-sm shadow-[0_16px_40px_rgba(22,25,48,0.25)]",
                toneClass[t.tone],
              )}
            >
              <Icon name={toneIcon[t.tone]} size={18} className="mt-0.5 flex-none" />
              <span className="flex-1">{t.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

/** `const toast = useToast(); toast("Tersimpan")` */
export const useToast = () => useContext(ToastCtx);

/* ================================================================== */
/* Status pill — status enum FSD → label Indonesia + warna            */
/* ================================================================== */

type Tone = "green" | "amber" | "red" | "blue" | "gray" | "navy" | "lime";
const toneCls: Record<Tone, string> = {
  green: "bg-success-soft text-success",
  amber: "bg-warning-soft text-warning",
  red: "bg-danger-soft text-danger",
  blue: "bg-brand-blue-soft text-brand-blue-deep",
  gray: "bg-canvas text-ink-muted",
  navy: "bg-brand-navy text-white",
  lime: "bg-brand-lime text-brand-navy",
};

/** Peta status FSD (registrations, payments, exam_sessions, dll.). */
export const STATUS: Record<string, { label: string; tone: Tone }> = {
  // umum
  ACTIVE: { label: "Aktif", tone: "green" },
  INACTIVE: { label: "Nonaktif", tone: "gray" },
  SUSPENDED: { label: "Ditangguhkan", tone: "red" },
  INVITED: { label: "Diundang", tone: "blue" },
  DRAFT: { label: "Draf", tone: "gray" },
  // registrations
  PENDING_REVIEW: { label: "Menunggu tinjauan", tone: "amber" },
  AWAITING_PAYMENT: { label: "Menunggu bayar", tone: "amber" },
  REJECTED: { label: "Ditolak", tone: "red" },
  CANCELLED: { label: "Dibatalkan", tone: "gray" },
  // payments
  PENDING: { label: "Menunggu", tone: "amber" },
  PROCESSING: { label: "Diproses", tone: "blue" },
  PAID: { label: "Lunas", tone: "green" },
  EXPIRED: { label: "Kedaluwarsa", tone: "gray" },
  FAILED: { label: "Gagal", tone: "red" },
  ANOMALY: { label: "Anomali", tone: "red" },
  REFUNDED: { label: "Dikembalikan", tone: "gray" },
  // competitions
  PUBLISHED: { label: "Terbit", tone: "blue" },
  REGISTRATION_OPEN: { label: "Pendaftaran dibuka", tone: "green" },
  REGISTRATION_CLOSED: { label: "Pendaftaran ditutup", tone: "amber" },
  ONGOING: { label: "Berlangsung", tone: "lime" },
  COMPLETED: { label: "Selesai", tone: "navy" },
  ARCHIVED: { label: "Diarsipkan", tone: "gray" },
  // exam / sessions
  SCHEDULED: { label: "Terjadwal", tone: "blue" },
  OPEN: { label: "Dibuka", tone: "green" },
  CLOSED: { label: "Ditutup", tone: "gray" },
  NOT_STARTED: { label: "Belum mulai", tone: "gray" },
  IN_PROGRESS: { label: "Mengerjakan", tone: "blue" },
  SUBMITTED: { label: "Dikumpulkan", tone: "green" },
  SCORED: { label: "Dinilai", tone: "navy" },
  VOID: { label: "Dibatalkan", tone: "red" },
  // soal / paket
  REVIEW: { label: "Ditinjau", tone: "amber" },
  APPROVED: { label: "Disetujui", tone: "green" },
  LOCKED: { label: "Terkunci", tone: "navy" },
  // ranking / sertifikat / job
  CALCULATED: { label: "Dihitung", tone: "blue" },
  GENERATED: { label: "Dibuat", tone: "blue" },
  ISSUED: { label: "Terbit", tone: "green" },
  REVOKED: { label: "Dicabut", tone: "red" },
  QUEUED: { label: "Antre", tone: "gray" },
  RUNNING: { label: "Berjalan", tone: "blue" },
  DONE: { label: "Selesai", tone: "green" },
  SENT: { label: "Terkirim", tone: "green" },
};

export function StatusPill({ status, label }: { status: string; label?: string }) {
  const s = STATUS[status] ?? { label: status, tone: "gray" as Tone };
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap",
        toneCls[s.tone],
      )}
    >
      <span className="size-1.5 rounded-full bg-current opacity-70" />
      {label ?? s.label}
    </span>
  );
}

/* ================================================================== */
/* Kartu statistik                                                    */
/* ================================================================== */

export function AdminStat({
  label,
  value,
  hint,
  icon,
  tone = "blue",
  href,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon: IconName;
  tone?: "blue" | "lime" | "navy" | "amber" | "red" | "green";
  href?: string;
}) {
  const tile = {
    blue: "bg-brand-blue-soft text-brand-blue-deep",
    lime: "bg-brand-lime text-brand-navy",
    navy: "bg-brand-navy text-brand-lime",
    amber: "bg-warning-soft text-warning",
    red: "bg-danger-soft text-danger",
    green: "bg-success-soft text-success",
  }[tone];
  const body = (
    <>
      <span className={cx("flex size-11 flex-none items-center justify-center rounded-2xl", tile)}>
        <Icon name={icon} size={20} />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[13px] text-ink-muted">{label}</span>
        <span className="tabular text-2xl leading-tight font-semibold tracking-tight">{value}</span>
        {hint && <span className="text-xs text-ink-muted">{hint}</span>}
      </span>
    </>
  );
  const cls =
    "flex items-start gap-3.5 rounded-[24px] bg-surface p-5 shadow-[0_1px_2px_rgba(37,41,67,0.04),0_8px_24px_rgba(37,41,67,0.04)]";
  return href ? (
    <Link href={href} className={cx(cls, "transition hover:-translate-y-0.5 hover:shadow-[0_14px_32px_rgba(37,41,67,0.1)]")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/* ================================================================== */
/* Tombol & field                                                     */
/* ================================================================== */

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "lime";
const btnCls: Record<BtnVariant, string> = {
  primary: "bg-brand-navy text-white hover:bg-[#1b1e33] dark:bg-brand-blue dark:hover:bg-brand-blue-deep",
  secondary: "border border-line bg-surface text-ink hover:bg-canvas",
  ghost: "text-ink-muted hover:bg-canvas hover:text-ink",
  danger: "bg-danger text-white hover:brightness-95",
  lime: "bg-brand-lime text-brand-navy hover:brightness-95",
};

export function AdminButton({
  variant = "secondary",
  icon,
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant;
  icon?: IconName;
}) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
        btnCls[variant],
        className,
      )}
      {...rest}
    >
      {icon && <Icon name={icon} size={18} />}
      {children}
    </button>
  );
}

const fieldCls =
  "h-12 w-full rounded-2xl border border-transparent bg-canvas px-4 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:border-brand-blue focus:bg-surface focus:ring-4 focus:ring-brand-blue/10";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-ink">
        {label}
      </label>
      {children(id)}
      {hint && <span className="text-xs text-ink-muted">{hint}</span>}
    </div>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(fieldCls, props.className)} />;
}

export function SelectInput({
  options,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  options: { value: string; label: string }[];
}) {
  return (
    <select {...props} className={cx(fieldCls, "appearance-none pr-10", props.className)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      rows={4}
      {...props}
      className={cx(fieldCls, "h-auto min-h-28 py-3 leading-relaxed", props.className)}
    />
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        "relative inline-flex h-7 w-12 flex-none items-center rounded-full transition-colors",
        checked ? "bg-success" : "bg-line",
      )}
    >
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 500, damping: 34 }}
        className={cx("size-5 rounded-full bg-white shadow", checked ? "ml-6" : "ml-1")}
      />
    </button>
  );
}

/* ================================================================== */
/* Panel samping (detail / form) & dialog konfirmasi                  */
/* ================================================================== */

function useDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    d.addEventListener("cancel", onCancel);
    return () => d.removeEventListener("cancel", onCancel);
  }, [onClose]);
  return ref;
}

/** Panel geser dari kanan untuk detail atau formulir. */
export function SidePanel({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide = false,
  centered = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  centered?: boolean;
}) {
  const ref = useDialog(open, onClose);
  return (
    <dialog
      ref={ref}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cx(
        centered
          ? "m-auto h-[min(92dvh,900px)] max-h-[92dvh] w-[calc(100%-1rem)] bg-transparent p-2 backdrop:bg-brand-navy/12 backdrop:backdrop-blur-none sm:w-[calc(100%-1.5rem)] sm:p-3"
          : "m-0 ml-auto h-dvh max-h-dvh w-full bg-transparent p-2 backdrop:bg-brand-navy/30 backdrop:backdrop-blur-sm sm:p-3",
        centered ? (wide ? "max-w-[720px]" : "max-w-[520px]") : (wide ? "max-w-[720px]" : "max-w-[520px]"),
      )}
    >
      {open && (
        <motion.div
          initial={centered ? { scale: 0.98, opacity: 0 } : { x: 40, opacity: 0 }}
          animate={centered ? { scale: 1, opacity: 1 } : { x: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 380, damping: 36 }}
          className="flex h-full flex-col overflow-hidden rounded-[28px] bg-surface shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3 border-b border-line-soft p-5">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
              {subtitle && <p className="text-sm text-ink-muted">{subtitle}</p>}
            </div>
            <button
              type="button"
              aria-label="Tutup"
              onClick={onClose}
              className="flex size-10 flex-none items-center justify-center rounded-full bg-canvas"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-5">{children}</div>
          {footer && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-line-soft p-4">{footer}</div>
          )}
        </motion.div>
      )}
    </dialog>
  );
}

/** Dialog konfirmasi; `requireReason` mewajibkan alasan (aksi sensitif, FSD). */
export function ConfirmDialog({
  open,
  onClose,
  title,
  text,
  confirmLabel = "Ya, lanjutkan",
  danger = false,
  requireReason = false,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  text?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  requireReason?: boolean;
  onConfirm: (reason: string) => void;
}) {
  const ref = useDialog(open, onClose);
  const [reason, setReason] = useState("");
  const close = () => {
    setReason("");
    onClose();
  };
  return (
    <dialog
      ref={ref}
      onClick={(e) => e.target === ref.current && close()}
      className="m-auto w-[min(440px,calc(100vw-24px))] rounded-[28px] bg-surface p-0 shadow-2xl backdrop:bg-brand-navy/30 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="flex flex-col gap-4 p-6">
          <span
            className={cx(
              "flex size-12 items-center justify-center rounded-2xl",
              danger ? "bg-danger-soft text-danger" : "bg-brand-blue-soft text-brand-blue-deep",
            )}
          >
            <Icon name={danger ? "warning" : "info"} size={22} />
          </span>
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            {text && <p className="text-sm leading-relaxed text-ink-muted">{text}</p>}
          </div>
          {requireReason && (
            <Field label="Alasan (wajib, tercatat di audit log)">
              {(id) => (
                <TextArea
                  id={id}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Tulis alasan singkat…"
                />
              )}
            </Field>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <AdminButton onClick={close}>Batal</AdminButton>
            <AdminButton
              variant={danger ? "danger" : "primary"}
              disabled={requireReason && reason.trim().length < 5}
              onClick={() => {
                onConfirm(reason.trim());
                close();
              }}
            >
              {confirmLabel}
            </AdminButton>
          </div>
        </div>
      )}
    </dialog>
  );
}

/* ================================================================== */
/* Tabel data: cari, filter, urut, halaman, ekspor CSV, kartu di HP   */
/* ================================================================== */

export type Column<T> = {
  key: string;
  header: string;
  /** Isi sel; default: String(row[key]). */
  render?: (row: T) => ReactNode;
  /** Nilai untuk urut & CSV; default: row[key]. */
  value?: (row: T) => string | number;
  sortable?: boolean;
  /** Nilai khusus untuk urutan (mis. urutan jenjang); tidak dipakai untuk CSV. */
  sortValue?: (row: T) => string | number;
  align?: "left" | "right" | "center";
  /** Sembunyikan di kartu HP (kolom sekunder). */
  secondary?: boolean;
  className?: string;
};

export type TableFilter<T> = {
  key: string;
  label: string;
  options: { value: string; label: string }[];
  get: (row: T) => string;
};

function cellValue<T>(row: T, col: Column<T>): string | number {
  if (col.value) return col.value(row);
  const v = (row as Record<string, unknown>)[col.key];
  return typeof v === "number" ? v : String(v ?? "");
}

export function DataTable<T>({
  rows,
  columns,
  getKey,
  searchText,
  searchPlaceholder = "Cari…",
  filters = [],
  pageSize = 10,
  emptyText = "Tidak ada data sesuai filter",
  rowActions,
  onRowClick,
  toolbar,
  exportName,
  selectable = false,
  bulkActions,
}: {
  rows: T[];
  columns: Column<T>[];
  getKey: (row: T) => string;
  /** Teks yang dicari untuk tiap baris. */
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  filters?: TableFilter<T>[];
  pageSize?: number;
  emptyText?: string;
  rowActions?: (row: T) => ReactNode;
  onRowClick?: (row: T) => void;
  toolbar?: ReactNode;
  /** Nama file CSV; jika diisi, tombol "Ekspor CSV" muncul. */
  exportName?: string;
  selectable?: boolean;
  bulkActions?: (selected: T[], clear: () => void) => ReactNode;
}) {
  const reduce = useReducedMotion();
  const [q, setQ] = useState("");
  const [active, setActive] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const needle = q.trim().toLowerCase();
  let list = rows.filter((r) => {
    if (needle && searchText && !searchText(r).toLowerCase().includes(needle)) return false;
    return filters.every((f) => !active[f.key] || f.get(r) === active[f.key]);
  });
  if (sort) {
    const col = columns.find((c) => c.key === sort.key);
    if (col) {
      list = [...list].sort((a, b) => {
        const x = col.sortValue ? col.sortValue(a) : cellValue(a, col);
        const y = col.sortValue ? col.sortValue(b) : cellValue(b, col);
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "id")) * sort.dir;
      });
    }
  }
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  const current = Math.min(page, pages - 1);
  const view = list.slice(current * pageSize, current * pageSize + pageSize);
  const selectedRows = rows.filter((r) => selected.has(getKey(r)));
  const clear = () => setSelected(new Set());

  const exportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      columns.map((c) => esc(c.header)).join(","),
      ...list.map((r) => columns.map((c) => esc(cellValue(r, c))).join(",")),
    ];
    const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${exportName}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const toggleAll = () => {
    const keys = view.map(getKey);
    const all = keys.every((k) => selected.has(k));
    setSelected((s) => {
      const n = new Set(s);
      keys.forEach((k) => (all ? n.delete(k) : n.add(k)));
      return n;
    });
  };
  const toggleOne = (k: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-[28px] bg-surface p-4 shadow-[0_1px_2px_rgba(37,41,67,0.04),0_8px_24px_rgba(37,41,67,0.04)] sm:p-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        {searchText && (
          <label className="flex h-11 min-w-0 flex-[1_1_240px] items-center gap-2 rounded-full bg-canvas px-4 text-ink-muted focus-within:ring-4 focus-within:ring-brand-blue/10">
            <Icon name="search" size={18} />
            <span className="sr-only">Cari</span>
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
            />
          </label>
        )}
        {filters.map((f) => (
          <label key={f.key} className="relative">
            <span className="sr-only">{f.label}</span>
            <select
              value={active[f.key] ?? ""}
              onChange={(e) => {
                setActive((a) => ({ ...a, [f.key]: e.target.value }));
                setPage(0);
              }}
              className={cx(
                "h-11 appearance-none rounded-full border pr-9 pl-4 text-sm outline-none",
                active[f.key] ? "border-brand-navy bg-brand-navy text-white" : "border-line bg-surface text-ink",
              )}
            >
              <option value="">{f.label}: Semua</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {f.label}: {o.label}
                </option>
              ))}
            </select>
            <Icon
              name="chevronRight"
              size={14}
              className={cx("pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 rotate-90", active[f.key] ? "text-white" : "text-ink-muted")}
            />
          </label>
        ))}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {toolbar}
          {exportName && (
            <AdminButton icon="download" onClick={exportCsv}>
              Ekspor CSV
            </AdminButton>
          )}
        </div>
      </div>

      {/* Aksi massal */}
      <AnimatePresence>
        {selectable && selectedRows.length > 0 && bulkActions && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="flex flex-wrap items-center gap-2 overflow-hidden rounded-2xl bg-brand-navy px-4 py-2.5 text-sm text-white"
          >
            <span className="font-medium">{selectedRows.length} dipilih</span>
            <div className="ml-auto flex flex-wrap gap-2">{bulkActions(selectedRows, clear)}</div>
          </motion.div>
        )}
      </AnimatePresence>

      <span className="text-xs text-ink-muted" aria-live="polite">
        {list.length} data{needle || Object.values(active).some(Boolean) ? " sesuai filter" : ""}
      </span>

      {/* Desktop/tablet: tabel */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[720px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-muted">
              {selectable && (
                <th className="w-10 border-b border-line-soft pb-3 pl-2">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua di halaman ini"
                    checked={view.length > 0 && view.every((r) => selected.has(getKey(r)))}
                    onChange={toggleAll}
                    className="size-4 accent-brand-navy"
                  />
                </th>
              )}
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cx(
                    "border-b border-line-soft px-3 pb-3 font-medium whitespace-nowrap",
                    c.align === "right" && "text-right",
                    c.align === "center" && "text-center",
                  )}
                  aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                >
                  {c.sortable ? (
                    <button
                      type="button"
                      onClick={() =>
                        // Siklus: naik → turun → kembali ke urutan default.
                        setSort((s) => (s?.key !== c.key ? { key: c.key, dir: 1 } : s.dir === 1 ? { key: c.key, dir: -1 } : null))
                      }
                      className="inline-flex items-center gap-1 hover:text-ink"
                    >
                      {c.header}
                      <Icon
                        name="chevronRight"
                        size={12}
                        className={cx(
                          "transition",
                          sort?.key === c.key ? (sort.dir === 1 ? "-rotate-90 text-ink" : "rotate-90 text-ink") : "rotate-90 opacity-40",
                        )}
                      />
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
              {rowActions && <th className="border-b border-line-soft px-3 pb-3 text-right font-medium">Aksi</th>}
            </tr>
          </thead>
          <tbody>
            {view.map((r, i) => {
              const k = getKey(r);
              return (
                <motion.tr
                  key={k}
                  initial={reduce ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: reduce ? 0 : i * 0.015 }}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                  className={cx(
                    "group",
                    onRowClick && "cursor-pointer",
                    selected.has(k) ? "bg-brand-blue-soft/60" : "hover:bg-canvas/70",
                  )}
                >
                  {selectable && (
                    <td className="border-b border-line-soft py-3 pl-2" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label="Pilih baris"
                        checked={selected.has(k)}
                        onChange={() => toggleOne(k)}
                        className="size-4 accent-brand-navy"
                      />
                    </td>
                  )}
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={cx(
                        "border-b border-line-soft px-3 py-3 align-middle",
                        c.align === "right" && "text-right",
                        c.align === "center" && "text-center",
                        c.className,
                      )}
                    >
                      {c.render ? c.render(r) : String(cellValue(r, c))}
                    </td>
                  ))}
                  {rowActions && (
                    <td className="border-b border-line-soft px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1.5">{rowActions(r)}</div>
                    </td>
                  )}
                </motion.tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* HP: kartu */}
      <ul className="flex flex-col gap-2.5 md:hidden">
        {view.map((r) => {
          const k = getKey(r);
          const [primary, ...rest] = columns;
          return (
            <li
              key={k}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={cx("flex flex-col gap-2.5 rounded-2xl border border-line-soft p-4", onRowClick && "cursor-pointer active:bg-canvas")}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 font-medium">{primary.render ? primary.render(r) : String(cellValue(r, primary))}</div>
                {selectable && (
                  <input
                    type="checkbox"
                    aria-label="Pilih baris"
                    checked={selected.has(k)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggleOne(k)}
                    className="mt-1 size-5 accent-brand-navy"
                  />
                )}
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[13px]">
                {rest
                  .filter((c) => !c.secondary)
                  .map((c) => (
                    <div key={c.key} className="flex min-w-0 flex-col gap-0.5">
                      <dt className="text-[11px] text-ink-muted">{c.header}</dt>
                      <dd className="min-w-0 break-words">{c.render ? c.render(r) : String(cellValue(r, c))}</dd>
                    </div>
                  ))}
              </dl>
              {rowActions && (
                <div className="flex flex-wrap gap-1.5 border-t border-line-soft pt-2.5" onClick={(e) => e.stopPropagation()}>
                  {rowActions(r)}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {view.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-canvas px-4 py-10 text-center">
          <Icon name="search" size={24} className="text-ink-muted" />
          <span className="text-sm font-medium">{emptyText}</span>
          {(needle || Object.values(active).some(Boolean)) && (
            <AdminButton
              variant="ghost"
              onClick={() => {
                setQ("");
                setActive({});
              }}
            >
              Reset filter
            </AdminButton>
          )}
        </div>
      )}

      {/* Paginasi */}
      {pages > 1 && (
        <nav aria-label="Halaman tabel" className="flex items-center justify-between gap-2 text-sm">
          <span className="text-ink-muted">
            Halaman {current + 1} dari {pages}
          </span>
          <div className="flex gap-1.5">
            <AdminButton
              variant="secondary"
              aria-label="Sebelumnya"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
              className="w-11 px-0"
            >
              <Icon name="chevronLeft" size={18} />
            </AdminButton>
            <AdminButton
              variant="secondary"
              aria-label="Berikutnya"
              disabled={current >= pages - 1}
              onClick={() => setPage(current + 1)}
              className="w-11 px-0"
            >
              <Icon name="chevronRight" size={18} />
            </AdminButton>
          </div>
        </nav>
      )}
    </div>
  );
}

/** Tombol ikon kecil untuk kolom aksi tabel. */
export function RowAction({
  icon,
  label,
  onClick,
  tone = "default",
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  tone?: "default" | "danger";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx(
        "flex size-10 items-center justify-center rounded-full transition",
        tone === "danger" ? "text-danger hover:bg-danger-soft" : "text-ink-muted hover:bg-canvas hover:text-ink",
      )}
    >
      <Icon name={icon} size={18} />
    </button>
  );
}

/** Tab segmen (Harian/Mingguan, status, dll.) dengan pill bergeser. */
export function Segmented<V extends string>({
  value,
  onChange,
  options,
  label,
  id,
}: {
  value: V;
  onChange: (v: V) => void;
  options: { value: V; label: string; count?: number }[];
  label: string;
  /** layoutId unik per halaman. */
  id: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex max-w-full overflow-x-auto rounded-full bg-canvas p-1 [scrollbar-width:none]">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={cx(
              "relative min-h-10 flex-none rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors",
              on ? "text-white" : "text-ink-muted hover:text-ink",
            )}
          >
            {on && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-full bg-brand-navy"
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative flex items-center gap-1.5">
              {o.label}
              {o.count !== undefined && (
                <span className={cx("rounded-full px-1.5 text-[11px]", on ? "bg-white/20" : "bg-surface")}>{o.count}</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Format rupiah. */
export const rupiah = (n: number) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

/** Tanggal pendek WIB yang aman untuk SSR. */
export function fmtDate(iso: string, withTime = false) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const } : {}),
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}
