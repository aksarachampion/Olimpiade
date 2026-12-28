"use client";

/**
 * Bagian bersama halaman Penilaian, Ranking, dan Sertifikat (UI-ADM-12/13/14).
 * Semua data dari server lewat /api/admin/...; tidak ada data contoh.
 */

import { useState } from "react";
import { AdminButton, Field, SidePanel, TextArea } from "@/components/admin/kit";
import { cx } from "@/components/ui/primitives";
import { MEDAL_TONE } from "@/lib/medal-tone";
import type { MedalCategory } from "@/lib/medal";
import { readJson } from "@/lib/read-json";

export type Competition = { id: string; name: string; status: string };

/** GET/POST JSON; melempar Error berisi pesan server yang ramah. */
export async function apiFetch<T>(url: string, init?: { method?: "POST"; body?: unknown }): Promise<T> {
  const response = await fetch(url, {
    method: init?.method ?? "GET",
    cache: "no-store",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const body = await readJson<T>(response);
  if (!response.ok || body.error) {
    // Error validasi: tampilkan pesan field pertama (mis. "Alasan minimal 10 karakter.").
    const fields = (body.error as { fields?: Record<string, string> } | undefined)?.fields;
    throw new Error((fields && Object.values(fields)[0]) || body.error?.message || "Permintaan gagal. Coba lagi.");
  }
  return body as T;
}

export const errorMessage = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/** Durasi pengerjaan: "1:05:12" atau "45:03". */
export function fmtDuration(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0");
  return `${h ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

/** Tanggal + jam WIB; "-" bila kosong. */
export function fmtDateTime(iso: string | null | undefined) {
  if (!iso) return "-";
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta" }).format(new Date(iso));
}

export function EventFilter({ competitions, value, onChange }: { competitions: Competition[]; value: string; onChange: (id: string) => void }) {
  return (
    <label className="relative flex min-w-0 flex-[1_1_260px] sm:max-w-sm">
      <span className="sr-only">Pilih event</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-full appearance-none rounded-full border border-line bg-surface pr-9 pl-4 text-sm text-ink outline-none focus:border-brand-blue focus:ring-4 focus:ring-brand-blue/10"
      >
        <option value="">Semua event</option>
        {competitions.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <span aria-hidden className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-xs text-ink-muted">▾</span>
    </label>
  );
}

export function MedalBadge({ medal, label }: { medal: MedalCategory | null; label: string }) {
  if (!medal) return <span className="text-ink-muted">-</span>;
  return <span className={cx("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap", MEDAL_TONE[medal])}>{label}</span>;
}

/** Kotak pesan error pemuatan dengan tombol coba lagi. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
      <span>{message}</span>
      <AdminButton icon="refresh" onClick={onRetry}>
        Coba lagi
      </AdminButton>
    </div>
  );
}

/**
 * Dialog konfirmasi dengan alasan (opsional/wajib, panjang minimal mengikuti validasi server).
 * Dipakai untuk rescore, publikasi ranking, dan pencabutan sertifikat.
 */
export function ReasonDialog({
  open,
  onClose,
  title,
  text,
  confirmLabel,
  minLength = 10,
  optional = false,
  danger = false,
  busy = false,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  text: React.ReactNode;
  confirmLabel: string;
  minLength?: number;
  optional?: boolean;
  danger?: boolean;
  busy?: boolean;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  const valid = optional ? trimmed.length === 0 || trimmed.length >= 3 : trimmed.length >= minLength;
  const close = () => {
    setReason("");
    onClose();
  };
  return (
    <SidePanel
      open={open}
      onClose={close}
      centered
      title={title}
      footer={
        <>
          <AdminButton onClick={close}>Batal</AdminButton>
          <AdminButton
            variant={danger ? "danger" : "primary"}
            disabled={!valid || busy}
            onClick={() => {
              onConfirm(trimmed);
              setReason("");
            }}
          >
            {busy ? "Memproses…" : confirmLabel}
          </AdminButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="text-sm leading-relaxed text-ink-muted">{text}</div>
        <Field
          label={optional ? "Alasan (opsional, tercatat di audit log)" : "Alasan (wajib, tercatat di audit log)"}
          hint={optional ? undefined : `Minimal ${minLength} karakter (${trimmed.length}/${minLength}).`}
        >
          {(id) => <TextArea id={id} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Tulis alasan singkat…" />}
        </Field>
      </div>
    </SidePanel>
  );
}
