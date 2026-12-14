"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AdminButton } from "@/components/admin/kit";
import { Icon } from "@/components/ui/icon";
import { Note } from "@/components/ui/primitives";
import { normalizeAdminWhatsAppNumber } from "@/lib/admin-whatsapp";
import { readJson } from "@/lib/read-json";

/** POST JSON ke route admin yang membalas password sementara; error → Error berpesan aman. */
export async function postAdminJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await readJson<T>(res);
  if (!res.ok) {
    const fields = (data.error as { fields?: Record<string, string> } | undefined)?.fields;
    const detail = fields ? Object.values(fields)[0] : undefined;
    throw new Error(detail || data.error?.message || `Permintaan gagal (HTTP ${res.status}).`);
  }
  return data;
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export type TempPasswordInfo = {
  title: string;
  name: string;
  email: string;
  password: string;
  /** Pesan siap kirim lewat WhatsApp (berisi password). */
  message: string;
  /** Tautan chat WhatsApp TANPA isi pesan (password tidak ikut masuk URL/riwayat browser). */
  whatsappHref?: string | null;
  notice?: ReactNode;
};

/**
 * Menampilkan password sementara SATU KALI. Dialog tidak bisa ditutup dengan Esc/klik luar
 * supaya panitia tidak kehilangan password sebelum sempat menyalinnya.
 */
export function TempPasswordDialog({ info, onClose }: { info: TempPasswordInfo | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState<"password" | "message" | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (info && !d.open) d.showModal();
    if (!info && d.open) d.close();
  }, [info]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onCancel = (e: Event) => e.preventDefault();
    d.addEventListener("cancel", onCancel);
    return () => d.removeEventListener("cancel", onCancel);
  }, []);

  const doCopy = async (what: "password" | "message", text: string) => {
    if (await copy(text)) setCopied(what);
  };

  const close = () => {
    setCopied(null);
    onClose();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby="temp-password-title"
      className="m-auto w-[min(480px,calc(100vw-24px))] rounded-[28px] bg-surface p-0 shadow-2xl backdrop:bg-brand-navy/30 backdrop:backdrop-blur-sm"
    >
      {info && (
        <div className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <h2 id="temp-password-title" className="text-lg font-semibold tracking-tight">
              {info.title}
            </h2>
            <p className="text-sm text-ink-muted">
              {info.name} · {info.email}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium">Password sementara</span>
            <div className="flex items-center gap-2 rounded-2xl border border-line bg-canvas p-3">
              <code className="flex-1 font-mono text-xl font-semibold tracking-wider select-all break-all" aria-label="Password sementara">
                {info.password}
              </code>
              <AdminButton icon={copied === "password" ? "check" : "clipboard"} onClick={() => void doCopy("password", info.password)}>
                {copied === "password" ? "Tersalin" : "Salin"}
              </AdminButton>
            </div>
          </div>

          <Note tone="warning">
            <strong>Password ini hanya ditampilkan sekali.</strong> Setelah dialog ditutup, password tidak bisa dilihat lagi; bila hilang, lakukan reset
            ulang. Kirim hanya lewat WhatsApp pribadi ke pemilik akun, jangan di grup.
          </Note>

          {info.notice}

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium">Pesan untuk WhatsApp</span>
            <p className="rounded-2xl bg-canvas p-3 text-sm leading-relaxed whitespace-pre-line text-ink-muted">{info.message}</p>
            <div className="flex flex-wrap gap-2">
              <AdminButton icon={copied === "message" ? "check" : "clipboard"} onClick={() => void doCopy("message", info.message)}>
                {copied === "message" ? "Pesan tersalin" : "Salin pesan"}
              </AdminButton>
              {info.whatsappHref && (
                <a
                  href={info.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-canvas"
                >
                  <Icon name="chat" size={18} />
                  Buka chat WhatsApp
                </a>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <AdminButton variant="primary" icon="check" onClick={close}>
              Sudah saya salin, tutup
            </AdminButton>
          </div>
        </div>
      )}
    </dialog>
  );
}

/** Tautan chat wa.me dari nomor tersimpan (+62…/08…), tanpa isi pesan. */
export function whatsappChatHref(raw: string | null | undefined): string | null {
  const number = normalizeAdminWhatsAppNumber(raw);
  return number ? `https://wa.me/${number}` : null;
}
