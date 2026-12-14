"use client";

/**
 * Komponen kecil untuk halaman Peserta (UI-ADM-02). Lokal di sini agar kit
 * admin tidak diubah.
 */

import type { ReactNode } from "react";
import { StatusPill, fmtDate } from "@/components/admin/kit";
import { Icon, type IconName } from "@/components/ui/icon";
import { cx } from "@/components/ui/primitives";

export type RegType = "FREE" | "VIP";
export type StatusLog = { at: string; status: string; by: string; note?: string | null };

/* ---------- util ---------- */

export function downloadCsv(name: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))];
  const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function copyText(text: string) {
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
}

/* ---------- tampilan ---------- */

export function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span
      aria-hidden
      className={cx(
        "flex flex-none items-center justify-center rounded-full bg-brand-blue-soft font-semibold text-brand-blue-deep",
        size === "lg" ? "size-14 text-lg" : "size-9 text-xs",
      )}
    >
      {initials || "?"}
    </span>
  );
}

export function TypeBadge({ type }: { type: RegType }) {
  return type === "VIP" ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-lime px-2.5 py-1 text-xs font-semibold text-brand-navy">
      <Icon name="star" size={12} />
      VIP
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-muted">
      Gratis
    </span>
  );
}

export function KV({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-xs text-ink-muted">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function EmptyBlock({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl bg-canvas px-4 py-8 text-center">
      <Icon name={icon} size={22} className="text-ink-muted" />
      <span className="text-sm font-medium">{title}</span>
      {text && <span className="max-w-sm text-xs leading-relaxed text-ink-muted">{text}</span>}
      {action}
    </div>
  );
}

export function Timeline({ items }: { items: StatusLog[] }) {
  return (
    <ol className="flex flex-col">
      {items.map((it, k) => (
        <li key={`${it.at}-${k}`} className="relative flex gap-3 pb-4 last:pb-0">
          {k < items.length - 1 && <span aria-hidden className="absolute top-5 bottom-0 left-[7px] w-px bg-line" />}
          <span aria-hidden className="mt-1 size-[15px] flex-none rounded-full border-[3px] border-surface bg-brand-blue ring-1 ring-line" />
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={it.status} />
              <span className="tabular text-xs text-ink-muted">{fmtDate(it.at, true)}</span>
            </div>
            <span className="text-xs text-ink-muted">
              oleh <span className="text-ink">{it.by}</span>
              {it.note ? ` — ${it.note}` : ""}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
