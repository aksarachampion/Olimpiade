"use client";

import { useRouter } from "next/navigation";
import { useCallback, useId, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Card, IconTile, cx } from "@/components/ui/primitives";
import { PolicyPdfReader } from "@/components/policy-pdf-reader";
import {
  levels,
  type LevelKey,
} from "@/lib/sample/event";
import { subjectDurationMinutes } from "@/lib/subject-catalog";
import { canConsentAfterPdfClose, registrationHandoffUrl } from "@/lib/policy-reading";

/** Kartu panduan menahan alur event sampai PDF dibuka, ditutup, dan persetujuan tercatat server-side. */
export function GuideCard({ eventId, initialPackage, alreadyConsented }: { eventId: string | null; initialPackage: "FREE" | "VIP" | null; alreadyConsented: boolean }) {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  // Peserta yang memilih paket sebelum membaca buku panduan diberi popup dan diarahkan ke PDF.
  const [readPromptOpen, setReadPromptOpen] = useState(() => Boolean(eventId && initialPackage && !alreadyConsented));
  const [pdfOpened, setPdfOpened] = useState(false);
  const [pdfClosed, setPdfClosed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const policyReady = canConsentAfterPdfClose({ pdfOpened, pdfClosed });
  const saveConsent = (checked: boolean) => setAgreed(checked && policyReady);

  const submitConsent = async () => {
    if (!eventId || !policyReady || !agreed || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/policy/consent", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competitionId: eventId }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Persetujuan belum berhasil disimpan.");
      router.push(registrationHandoffUrl(eventId, initialPackage));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Persetujuan belum berhasil disimpan.");
    } finally {
      setSaving(false);
    }
  };
  const markPdfOpened = useCallback(() => setPdfOpened(true), []);

  return (
    <Card as="section" id="buku-panduan" className="flex flex-col gap-4">
      <IconTile className="size-12 rounded-[14px]"><Icon name="book" /></IconTile>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold">Buku panduan event</h2>
        <span className="text-[13px] text-ink-muted">PDF · wajib dibaca sebelum mendaftar</span>
      </div>
      <button type="button" disabled={!eventId} onClick={() => { setError(""); setReaderOpen(true); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-[1.5px] border-brand-blue px-4 text-sm font-bold text-brand-blue-deep hover:bg-brand-blue-soft disabled:cursor-not-allowed disabled:opacity-50"><Icon name="book" size={18} />Buka buku panduan (PDF)</button>
      <label className={`flex items-start gap-2.5 text-sm leading-relaxed ${policyReady ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}>
        <input type="checkbox" checked={agreed} disabled={!policyReady || saving} onChange={(event) => saveConsent(event.target.checked)} className="mt-0.5 size-[18px] flex-none accent-brand-blue" />
        <span>Saya telah membaca buku panduan dan menyetujui seluruh kebijakan yang berlaku.</span>
      </label>
      {!eventId && <p role="alert" className="text-xs text-danger">Tidak ada event aktif yang dapat dipilih saat ini.</p>}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      <button type="button" disabled={!eventId || !policyReady || !agreed || saving} onClick={() => void submitConsent()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-blue px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
        {saving ? "Menyimpan persetujuan…" : "Lanjut pilih paket"} <Icon name="arrowRight" size={18} />
      </button>
      {readPromptOpen && eventId && !readerOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-4">
          <section role="alertdialog" aria-modal="true" aria-labelledby="read-prompt-title" className="flex w-full max-w-md flex-col gap-4 rounded-3xl bg-surface p-6 shadow-2xl">
            <IconTile className="size-12 rounded-[14px]"><Icon name="book" /></IconTile>
            <div className="flex flex-col gap-1.5">
              <h3 id="read-prompt-title" className="text-lg font-bold">Silakan baca buku panduan terlebih dahulu</h3>
              <p className="text-sm leading-relaxed text-ink-muted">Sebelum memilih paket Gratis atau VIP, baca buku panduan event ini dan setujui kebijakan yang berlaku.</p>
            </div>
            <div className="flex flex-wrap justify-end gap-2.5">
              <button type="button" onClick={() => setReadPromptOpen(false)} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line px-4 text-sm font-bold text-ink-muted hover:bg-canvas">Nanti</button>
              <button type="button" onClick={() => { setReadPromptOpen(false); setError(""); setReaderOpen(true); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-blue px-4 text-sm font-bold text-white"><Icon name="book" size={18} />Buka buku panduan</button>
            </div>
          </section>
        </div>
      )}
      {readerOpen && eventId && <PolicyPdfReader eventId={eventId} onClose={() => { setReaderOpen(false); if (pdfOpened) setPdfClosed(true); }} onOpened={markPdfOpened} />}
    </Card>
  );
}

/** Daftar mapel per jenjang dengan tab. */
export function SubjectsByLevel({ subjectsByLevel }: { subjectsByLevel: Record<LevelKey, Array<{ name: string; durationMinutes: number }>> }) {
  const [level, setLevel] = useState<LevelKey>("SMA");
  const panelId = useId();

  return (
    <Card as="section" className="flex flex-col gap-[18px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Mapel per jenjang</h2>
        <div
          role="tablist"
          aria-label="Jenjang"
          className="flex max-w-full gap-1.5 overflow-x-auto rounded-[14px] bg-canvas p-1"
        >
          {levels.map((lv) => {
            const selected = lv.key === level;
            return (
              <button
                key={lv.key}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={panelId}
                onClick={() => setLevel(lv.key)}
                className={cx(
                  "min-h-10 flex-none rounded-[10px] px-3.5 text-[13px] font-bold whitespace-nowrap transition",
                  selected ? "bg-brand-navy text-white" : "text-ink-muted hover:text-ink",
                )}
              >
                {lv.label}
              </button>
            );
          })}
        </div>
      </div>
      <ul id={panelId} role="tabpanel" className="flex flex-wrap gap-2.5">
        {subjectsByLevel[level].map(({ name }) => (
          <li
            key={name}
            className="inline-flex items-center gap-2 rounded-xl border border-line px-3.5 py-2.5 text-sm font-semibold"
          >
            <span aria-hidden="true" className="size-2 rounded-full bg-brand-blue" />
            {name}
            <span className="text-xs font-medium text-ink-muted">
              {subjectDurationMinutes(name)} mnt
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
