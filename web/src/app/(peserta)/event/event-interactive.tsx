"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { ButtonLink, Card, IconTile, cx } from "@/components/ui/primitives";
import { estimatedServerNowMs, formatClock, serverOffsetMs } from "@/lib/exam-clock";

// pdfjs-dist cukup besar: muat hanya saat pengguna membuka buku panduan.
const PolicyPdfReader = dynamic(
  () => import("@/components/policy-pdf-reader").then((m) => m.PolicyPdfReader),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-4 text-sm font-semibold text-white">
        Memuat pembaca buku panduan…
      </div>
    ),
  },
);
import {
  levels,
  type LevelKey,
} from "@/lib/sample/event";
import { canConsentAfterPdfClose, registrationHandoffUrl } from "@/lib/policy-reading";
import { readJson } from "@/lib/read-json";

const fmtConsentDate = (iso: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta" }).format(new Date(iso));

/** Kartu panduan menahan alur event sampai PDF dibuka, ditutup, dan persetujuan tercatat server-side. */
export function GuideCard({ eventId, initialPackage, alreadyConsented, consentedAt = null, guidebookAvailable = true }: { eventId: string | null; initialPackage: "FREE" | "VIP" | null; alreadyConsented: boolean; consentedAt?: string | null; guidebookAvailable?: boolean }) {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  // Peserta yang memilih paket sebelum membaca buku panduan diberi popup dan diarahkan ke PDF.
  // Persetujuan cukup sekali per event + versi dokumen: bila sudah tercatat, centang dianggap terpenuhi.
  const priorConsent = Boolean(eventId && (alreadyConsented || consentedAt));
  const [readPromptOpen, setReadPromptOpen] = useState(() => Boolean(eventId && initialPackage && !priorConsent && guidebookAvailable));
  const [pdfOpened, setPdfOpened] = useState(false);
  const [pdfClosed, setPdfClosed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const policyReady = priorConsent || canConsentAfterPdfClose({ pdfOpened, pdfClosed });
  const isAgreed = priorConsent || agreed;
  const saveConsent = (checked: boolean) => setAgreed(checked && policyReady);

  const submitConsent = async () => {
    if (!eventId || !policyReady || !isAgreed || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/policy/consent", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competitionId: eventId }),
      });
      const body = await readJson<{ error?: unknown }>(response);
      const message = typeof body.error === "string" ? body.error : body.error?.message;
      if (!response.ok) throw new Error(message ?? "Persetujuan belum berhasil disimpan.");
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
      <button type="button" disabled={!eventId || !guidebookAvailable} onClick={() => { setError(""); setReaderOpen(true); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-[1.5px] border-brand-blue px-4 text-sm font-bold text-brand-blue-deep hover:bg-brand-blue-soft disabled:cursor-not-allowed disabled:opacity-50"><Icon name="book" size={18} />Buka buku panduan (PDF)</button>
      {eventId && !guidebookAvailable && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2.5 text-[13px] leading-relaxed text-warning">
          <Icon name="info" size={16} className="mt-0.5 flex-none" />
          <span><b>Buku panduan belum diunggah panitia.</b> {priorConsent ? "Kamu tetap bisa melanjutkan dengan persetujuan sebelumnya." : "Pendaftaran bisa dilanjutkan setelah buku panduan resmi tersedia."}</span>
        </p>
      )}
      {priorConsent ? (
        <div className="flex flex-col gap-1.5 rounded-xl bg-brand-blue-tint p-3">
          <label className="flex items-start gap-2.5 text-sm leading-relaxed">
            <input type="checkbox" checked readOnly disabled aria-describedby="consent-note" className="mt-0.5 size-[18px] flex-none accent-brand-blue" />
            <span>Saya telah membaca buku panduan dan menyetujui seluruh kebijakan yang berlaku.</span>
          </label>
          <p id="consent-note" className="flex items-center gap-1.5 pl-7 text-xs font-semibold text-brand-blue-deep">
            <Icon name="check" size={14} />
            {consentedAt ? `Sudah disetujui pada ${fmtConsentDate(consentedAt)} WIB` : "Sudah disetujui"}
          </p>
          <p className="pl-7 text-xs text-ink-muted">Kamu tetap bisa membuka ulang buku panduan kapan saja.</p>
        </div>
      ) : (
        <label className={`flex items-start gap-2.5 text-sm leading-relaxed ${policyReady ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}>
          <input type="checkbox" checked={agreed} disabled={!policyReady || saving} onChange={(event) => saveConsent(event.target.checked)} className="mt-0.5 size-[18px] flex-none accent-brand-blue" />
          <span>Saya telah membaca buku panduan dan menyetujui seluruh kebijakan yang berlaku.</span>
        </label>
      )}
      {!eventId && <p role="alert" className="text-xs text-danger">Tidak ada event aktif yang dapat dipilih saat ini.</p>}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      {!initialPackage && eventId && <p className="text-center text-xs text-ink-muted">Pilih jalur <b>Gratis</b> atau <b>VIP</b> di kartu event dulu.</p>}
      <button type="button" disabled={!eventId || !initialPackage || !policyReady || !isAgreed || saving} onClick={() => void submitConsent()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-blue px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
        {saving ? "Menyimpan persetujuan…" : initialPackage ? `Lanjut daftar ${initialPackage === "FREE" ? "Gratis" : "VIP"} · pilih mapel` : "Lanjut pilih mapel"} <Icon name="arrowRight" size={18} />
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
type ScheduleItem = { id: string; name: string; durationMinutes: number; questionCount: number; windowStartAt: string; startCloseAt: string; windowEndAt: string };

const fmtTime = (iso: string) => new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta" }).format(new Date(iso));
/** Hitung mundur ramah dibaca: "309 hari 21 jam" bila ≥ 1 hari, selain itu HH:MM:SS. */
function countdownLabel(totalSeconds: number) {
  const days = Math.floor(totalSeconds / 86_400);
  if (days === 0) return formatClock(totalSeconds);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  return hours > 0 ? `${days} hari ${hours} jam` : `${days} hari`;
}

const fmtDay = (iso: string) => new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }).format(new Date(iso));

/** Card jadwal mapel: status & hitung mundur dari waktu server; tombol hanya saat jendela ujian dibuka. */
function SubjectScheduleCard({ item, examId, serverNow }: { item: ScheduleItem; examId: string | null; serverNow: string }) {
  const [offset] = useState(() => serverOffsetMs(serverNow, Date.now()));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const est = estimatedServerNowMs(now, offset);
  const start = Date.parse(item.windowStartAt);
  const windowEnd = Date.parse(item.windowEndAt);
  // Selesai = mulai + durasi, dibatasi akhir jendela (sama dengan aturan server).
  const finishAt = Math.min(start + item.durationMinutes * 60_000, windowEnd);
  const status = est < start ? "UPCOMING" : est <= finishAt ? "RUNNING" : "ENDED";
  const left = Math.max(0, Math.ceil((start - est) / 1000));
  const badge = status === "UPCOMING" ? "Akan datang" : status === "RUNNING" ? "Sedang berlangsung" : "Selesai";
  const badgeClass = status === "RUNNING" ? "bg-brand-lime text-brand-navy" : status === "UPCOMING" ? "bg-brand-blue-soft text-brand-blue-deep" : "bg-canvas text-ink-muted";
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="text-base font-bold">{item.name}</span>
        <span className={cx("rounded-full px-3 py-1 text-xs font-bold", badgeClass)}>{badge}</span>
      </div>
      <p className="text-sm text-ink-muted">{fmtDay(item.windowStartAt)}</p>
      <p className="text-sm font-semibold">Mulai {fmtTime(item.windowStartAt)} · Selesai {fmtTime(new Date(finishAt).toISOString())} WIB · {item.durationMinutes} menit · {item.questionCount} soal</p>
      {status === "UPCOMING" && <p className="tabular text-sm font-semibold text-brand-blue-deep">Dimulai dalam {countdownLabel(left)}</p>}
      {status === "ENDED" && <p className="text-sm text-ink-muted">Ujian telah berakhir.</p>}
      {status === "RUNNING" && examId && (
        <ButtonLink href={`/ujian/${examId}`} variant="blue" className="min-h-11 self-start px-5 text-sm font-bold">Mulai Ujian</ButtonLink>
      )}
      {status === "RUNNING" && !examId && <p className="text-sm text-ink-muted">Kamu belum terdaftar pada mapel ini.</p>}
    </article>
  );
}

export function SubjectsByLevel({ subjectsByLevel, myExamIds, serverNow, defaultLevel = null }: { subjectsByLevel: Record<LevelKey, ScheduleItem[]>; myExamIds: Record<string, string>; serverNow: string; defaultLevel?: LevelKey | null }) {
  // Tab awal = jenjang peserta; bila belum diatur, jenjang pertama yang punya mapel.
  const [level, setLevel] = useState<LevelKey>(
    () => defaultLevel ?? levels.find((lv) => subjectsByLevel[lv.key].length > 0)?.key ?? "SMA",
  );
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
      <div id={panelId} role="tabpanel" className="grid gap-3 md:grid-cols-2">
        {subjectsByLevel[level].length === 0 && <p className="text-sm text-ink-muted">Belum ada mapel untuk jenjang ini.</p>}
        {subjectsByLevel[level].map((item) => (
          <SubjectScheduleCard key={item.id} item={item} examId={myExamIds[item.id] ?? null} serverNow={serverNow} />
        ))}
      </div>
    </Card>
  );
}

/** Tombol buka buku panduan saja, untuk peserta yang sudah terdaftar (tanpa langkah persetujuan). */
export function GuideReaderButton({ eventId, available = true }: { eventId: string; available?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" disabled={!available} title={available ? undefined : "Buku panduan belum diunggah panitia"} onClick={() => setOpen(true)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border-[1.5px] border-brand-blue bg-surface px-4 text-sm font-bold text-brand-blue-deep hover:bg-brand-blue-soft disabled:cursor-not-allowed disabled:opacity-50"><Icon name="book" size={17} />Buku panduan</button>
      {open && <PolicyPdfReader eventId={eventId} onClose={() => setOpen(false)} onOpened={() => {}} />}
    </>
  );
}
