"use client";

import Link from "next/link";
import { ThemeLogo } from "@/components/brand/theme-logo";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { ButtonLink, cx } from "@/components/ui/primitives";
import PaperConfetti, { type PaperConfettiHandle } from "@/components/reactbits/PaperConfetti";
import { levelOf } from "@/lib/sample/ujian";
import { readJson } from "@/lib/read-json";
import { examQuestionMediaUrl, isQuestionMediaKey, mediaKeysOf } from "@/lib/question-media";
import { formatClock, nextClientSeq, remainingSeconds, secondsUntil, serverOffsetMs } from "@/lib/exam-clock";

/*
 * Ruang ujian. Waktu, deadline, dan validasi jawaban berasal dari SERVER.
 * Klien hanya menampilkan hitung mundur (offset dari jam server) dan mengirim jawaban
 * ke API autosave. Jawaban yang belum terkirim disimpan sementara di localStorage
 * agar tidak hilang saat koneksi terputus atau halaman di-refresh.
 */

export type ExamEntry = {
  registrationSubjectId: string;
  subject: string;
  level: string;
  eventName: string;
  windowStartAt: string;
  startCloseAt: string;
  windowEndAt: string;
  durationMinutes: number;
  packageReady: boolean;
  phase: "UPCOMING" | "OPEN" | "IN_PROGRESS" | "DONE" | "MISSED";
  session: { id: string; status: string; deadlineAt: string } | null;
  serverNow: string;
};

/** images/optionImages: URL gambar soal & opsi (route peserta yang memeriksa sesi). */
type ExamQuestion = { text: string; options: string[]; optionIds: string[]; images?: string[]; optionImages?: (string | null)[] };
type PaperBody = {
  subject: string;
  session: { serverNow: string; deadlineAt: string };
  questions: Array<{ number: number; content: string; media?: unknown; options: Array<{ id: string; content: string; mediaFileKey?: string | null }> }>;
  answers: Array<{ questionNumber: number; selectedOptionId: string | null; isFlagged: boolean }>;
};
export type ExamView = { subject: string; level: string; eventName: string; questions: ExamQuestion[] };

type PendingAnswer = { selectedOptionId: string | null; isFlagged: boolean; clientSeq: number };

const pendingKey = (sessionId: string) => `ac-ujian-pending-${sessionId}`;

function loadPending(sessionId: string): Record<number, PendingAnswer> {
  try {
    const raw = localStorage.getItem(pendingKey(sessionId));
    return raw ? (JSON.parse(raw) as Record<number, PendingAnswer>) : {};
  } catch {
    return {};
  }
}

function savePending(sessionId: string, data: Record<number, PendingAnswer>) {
  try {
    if (Object.keys(data).length === 0) localStorage.removeItem(pendingKey(sessionId));
    else localStorage.setItem(pendingKey(sessionId), JSON.stringify(data));
  } catch {
    // penyimpanan penuh/diblokir: jawaban tetap ada di memori halaman
  }
}

/** Id klien per tab (satu perangkat aktif per sesi dicek server). */
function getClientId() {
  const key = "ac-exam-client";
  let id = sessionStorage.getItem(key);
  if (!id || id.length < 8) {
    id = crypto.randomUUID();
    sessionStorage.setItem(key, id);
  }
  return id;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

export function ExamRoom({ entry }: { entry: ExamEntry }) {
  const [clientId] = useState(() => getClientId());
  const [offset, setOffset] = useState(() => serverOffsetMs(entry.serverNow, Date.now()));
  const [localNow, setLocalNow] = useState(() => Date.now());
  const [session, setSession] = useState(entry.session);
  const [view, setView] = useState<{ sessionId: string; deadlineAt: string; exam: ExamView; answers: Record<number, number>; flags: Record<number, boolean> } | null>(null);
  const [message, setMessage] = useState("");
  const [starting, setStarting] = useState(false);
  const startedRef = useRef(false);

  useEffect(() => {
    const id = setInterval(() => setLocalNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const startsIn = secondsUntil(entry.windowStartAt, offset, localNow);

  async function beginExam() {
    setStarting(true);
    setMessage("");
    try {
      // Selalu lewat /api/exam/start, juga saat melanjutkan sesi: endpoint ini idempoten dan menjadikan
      // tab/perangkat ini klien aktif (DEC-24). Tanpa itu, tab baru (clientId baru di sessionStorage)
      // ditolak 409 saat menyimpan jawaban maupun mengumpulkan.
      const res = await fetch("/api/exam/start", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ registrationSubjectId: entry.registrationSubjectId, clientId }) });
      const body = await readJson<{ sessionId?: string }>(res);
      if (!res.ok) throw new Error(body.error?.message ?? "Ujian belum dapat dimulai.");
      const sessionId = body.sessionId ?? session?.id;
      if (!sessionId) throw new Error("Ujian belum dapat dimulai.");
      const paperRes = await fetch(`/api/exam/sessions/${sessionId}/paper`, { cache: "no-store" });
      const paper = await readJson<PaperBody>(paperRes);
      if (!paperRes.ok) throw new Error(paper.error?.message ?? "Soal belum dapat dimuat.");
      const questions: ExamQuestion[] = paper.questions.map((q) => ({
        text: q.content,
        options: q.options.map((o) => o.content),
        optionIds: q.options.map((o) => o.id),
        images: mediaKeysOf(q.media).map((key) => examQuestionMediaUrl(sessionId, key)),
        optionImages: q.options.map((o) => (isQuestionMediaKey(o.mediaFileKey) ? examQuestionMediaUrl(sessionId, o.mediaFileKey) : null)),
      }));
      const answers: Record<number, number> = {};
      const flags: Record<number, boolean> = {};
      for (const a of paper.answers as Array<{ questionNumber: number; selectedOptionId: string | null; isFlagged: boolean }>) {
        const q = paper.questions.find((x: { number: number }) => x.number === a.questionNumber);
        if (q && a.selectedOptionId) {
          const idx = q.options.findIndex((o: { id: string }) => o.id === a.selectedOptionId);
          if (idx >= 0) answers[a.questionNumber] = idx;
        }
        if (a.isFlagged) flags[a.questionNumber] = true;
      }
      setOffset(serverOffsetMs(paper.session.serverNow, Date.now()));
      setSession({ id: sessionId, status: "IN_PROGRESS", deadlineAt: paper.session.deadlineAt });
      setView({
        sessionId,
        deadlineAt: paper.session.deadlineAt,
        exam: { subject: paper.subject, level: entry.level, eventName: entry.eventName, questions },
        answers,
        flags,
      });
    } catch (cause) {
      startedRef.current = false;
      setMessage(cause instanceof Error ? cause.message : "Ujian belum dapat dimulai.");
    } finally {
      setStarting(false);
    }
  }

  // Mulai otomatis saat jadwal server tercapai (atau langsung melanjutkan sesi yang sudah berjalan).
  useEffect(() => {
    if (startedRef.current || view) return;
    if (entry.phase === "DONE" || entry.phase === "MISSED") return;
    if (!session && startsIn > 0) return;
    if (!session && !entry.packageReady) return;
    startedRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- memulai ujian mengikuti jadwal server.
    void beginExam();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dijalankan sekali saat jadwal tercapai.
  }, [startsIn, session, view, entry.phase, entry.packageReady]);

  if (view) {
    return <ExamRunning key={view.sessionId} exam={view.exam} sessionId={view.sessionId} clientId={clientId} deadlineAt={view.deadlineAt} offset0={offset} initialAnswers={view.answers} initialFlags={view.flags} />;
  }

  if (entry.phase === "DONE") return <ExamNotice title="Ujian sudah selesai" text="Jawabanmu sudah dikumpulkan. Hasil diumumkan oleh panitia." />;
  if (entry.phase === "MISSED") return <ExamNotice title="Batas waktu memulai sudah lewat" text="Ujian ini tidak dapat dimulai lagi karena jadwal telah berakhir." />;
  if (!session && !entry.packageReady) return <ExamNotice title="Ujian belum dapat dimulai" text="Paket soal belum siap. Hubungi panitia." />;
  if (message) return <ExamNotice title="Ujian belum dapat dimulai" text={message} action={<button type="button" onClick={() => { startedRef.current = false; setMessage(""); }} className="min-h-11 rounded-xl bg-brand-blue px-5 text-sm font-bold text-white">Coba lagi</button>} />;

  return (
    <main className="flex min-h-screen items-center justify-center p-4 sm:p-6">
      <section className="flex w-full max-w-xl flex-col items-center gap-4 rounded-3xl border border-line bg-surface p-6 text-center sm:p-8">
        <p className="text-sm font-semibold text-ink-muted">{entry.eventName}</p>
        <h1 className="text-2xl font-bold">{entry.subject} · {entry.level}</h1>
        {starting || startsIn === 0 ? (
          <p className="text-sm font-semibold text-ink-muted" role="status">Memuat soal…</p>
        ) : (
          <>
            <p className="text-sm text-ink-muted">Ujian dibuka otomatis pada waktu server berikut.</p>
            <p className="tabular text-5xl font-semibold tracking-tight" aria-live="off">{formatClock(startsIn)}</p>
            <p className="text-xs text-ink-muted">Hitung mundur mengikuti jam server WIB. Soal tampil setelah ujian dimulai.</p>
          </>
        )}
      </section>
    </main>
  );
}

function ExamNotice({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4 sm:p-6">
      <section className="flex w-full max-w-md flex-col items-center gap-3 rounded-3xl border border-line bg-surface p-6 text-center sm:p-8">
        <h1 className="text-xl font-bold">{title}</h1>
        <p className="text-sm leading-relaxed text-ink-muted">{text}</p>
        {action}
        <ButtonLink href="/beranda" variant="outline">Kembali ke beranda</ButtonLink>
      </section>
    </main>
  );
}

function ExamRunning({
  exam,
  sessionId,
  clientId,
  deadlineAt,
  offset0,
  initialAnswers,
  initialFlags,
}: {
  exam: ExamView;
  sessionId: string;
  clientId: string;
  deadlineAt: string;
  offset0: number;
  initialAnswers: Record<number, number>;
  initialFlags: Record<number, boolean>;
}) {
  const total = exam.questions.length;
  const [cur, setCur] = useState(1);
  const [answers, setAnswers] = useState<Record<number, number>>(initialAnswers);
  const [flags, setFlags] = useState<Record<number, boolean>>(initialFlags);
  const [offset, setOffset] = useState(offset0);
  const [serverDeadline, setServerDeadline] = useState(deadlineAt);
  const [serverEnded, setServerEnded] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [initialQueue] = useState(() => loadPending(sessionId));
  const [pendingCount, setPendingCount] = useState(() => Object.keys(initialQueue).length);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [online, setOnline] = useState(() => navigator.onLine);
  const [leftCount, setLeftCount] = useState(0);
  const [showLeaveWarning, setShowLeaveWarning] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

  const queue = useRef<Record<number, PendingAnswer>>(initialQueue);
  const lastSeq = useRef(0);
  const flushing = useRef(false);
  const flushTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const submitGuard = useRef(false);
  // Pelanggaran & aktivitas tab dikirim ke server secara batch (lihat /events).
  const eventQueue = useRef<Array<{ type: string; at: string }>>([]);


  const remaining = remainingSeconds(serverDeadline, offset, now);
  const timeUp = remaining <= 0;
  const finished = submitted || timeUp || !!serverEnded;

  // Timer berjalan tiap detik (dihitung dari deadline server + offset).
  useEffect(() => {
    if (finished) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [finished]);

  const flushEvents = useCallback(async () => {
    if (eventQueue.current.length === 0) return;
    const batch = eventQueue.current.splice(0, 50);
    try {
      const res = await fetch(`/api/exam/sessions/${sessionId}/events`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ clientId, events: batch }) });
      if (!res.ok) throw new Error("events");
    } catch {
      eventQueue.current.unshift(...batch); // dicoba lagi pada batch berikutnya
    }
  }, [clientId, sessionId]);

  function recordEvent(type: string) {
    eventQueue.current.push({ type, at: new Date().toISOString() });
    if (type === "VISIBILITY_HIDDEN") setLeftCount((c) => c + 1);
  }

  // Kirim jawaban tertunda ke server. Berurutan, idempoten (clientSeq), dan dicoba ulang bila gagal.
  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      for (const key of Object.keys(queue.current)) {
        const qn = Number(key);
        const item = queue.current[qn];
        if (!item) continue;
        const res = await fetch(`/api/exam/sessions/${sessionId}/answers`, {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ clientId, questionNumber: qn, selectedOptionId: item.selectedOptionId, clientSeq: item.clientSeq, isFlagged: item.isFlagged }),
        });
        if (!res.ok) {
          const body = await readJson(res);
          if (res.status === 409 || res.status === 403 || body?.error?.code === "WINDOW_CLOSED") {
            setServerEnded(body?.error?.message ?? "Ujian sudah tidak aktif.");
            return;
          }
          throw new Error(body?.error?.message ?? "Jawaban belum tersimpan.");
        }
        // Hapus hanya bila belum digantikan oleh perubahan baru selama pengiriman.
        if (queue.current[qn] === item) delete queue.current[qn];
      }
      setSyncError("");
    } catch (cause) {
      setSyncError(cause instanceof Error ? cause.message : "Jawaban belum tersimpan; dicoba lagi otomatis.");
    } finally {
      flushing.current = false;
      savePending(sessionId, queue.current);
      setPendingCount(Object.keys(queue.current).length);
    }
  }, [clientId, sessionId]);

  const scheduleFlush = useCallback(() => {
    clearTimeout(flushTimer.current);
    flushTimer.current = setTimeout(() => void flush(), 400);
  }, [flush]);

  // Autosave berkala sebagai cadangan (jika ada yang tertinggal) + saat kembali online.
  useEffect(() => {
    if (finished) return;
    const id = setInterval(() => void flush(), 5000);
    const onOnline = () => { setOnline(true); recordEvent("RESUME"); void flush(); };
    const onOffline = () => { setOnline(false); recordEvent("OFFLINE"); };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [finished, flush]);

  // Sinkron status & deadline dari server (perpanjangan, sesi ditutup, dsb.).
  useEffect(() => {
    if (finished) return;
    const poll = async () => {
      try {
        const res = await fetch(`/api/exam/sessions/${sessionId}/status`, { cache: "no-store" });
        const body = await readJson<{ serverNow: string; deadlineAt: string; status: string }>(res);
        if (!res.ok) throw new Error(body.error?.message ?? "Status ujian gagal dimuat.");
        setOffset(serverOffsetMs(body.serverNow, Date.now()));
        setServerDeadline(body.deadlineAt);
        if (body.status !== "IN_PROGRESS") setServerEnded(body.status);
      } catch {
        setSyncError("Koneksi ke server bermasalah; waktu dihitung ulang saat tersambung.");
      }
    };
    void poll();
    const id = setInterval(() => void poll(), 15000);
    return () => clearInterval(id);
  }, [finished, sessionId]);

  // Peserta meninggalkan tab: dicatat; peringatan saat kembali.
  useEffect(() => {
    if (finished) return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") recordEvent("VISIBILITY_HIDDEN");
      else { recordEvent("VISIBILITY_VISIBLE"); setShowLeaveWarning(true); }
    };
    const onBlur = () => recordEvent("WINDOW_BLUR");
    const onFocus = () => recordEvent("WINDOW_FOCUS");
    const onCopy = () => recordEvent("COPY_ATTEMPT");
    const onPaste = () => recordEvent("PASTE_ATTEMPT");
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("copy", onCopy);
    document.addEventListener("paste", onPaste);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    window.addEventListener("beforeunload", onBeforeUnload);
    const flushId = setInterval(() => void flushEvents(), 5000);
    return () => {
      clearInterval(flushId);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("paste", onPaste);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [finished, flushEvents]);

  useEffect(() => () => clearTimeout(flushTimer.current), []);

  function enqueue(questionNumber: number, selectedOptionId: string | null, isFlagged: boolean, nowMs: number) {
    const seq = nextClientSeq(lastSeq.current, nowMs);
    lastSeq.current = seq;
    queue.current[questionNumber] = { selectedOptionId, isFlagged, clientSeq: seq };
    savePending(sessionId, queue.current);
    setPendingCount(Object.keys(queue.current).length);
    scheduleFlush();
  }

  const optionIdAt = (qn: number, idx: number | undefined) => (idx === undefined ? null : exam.questions[qn - 1]?.optionIds[idx] ?? null);

  // Submit hanya sekali: klien menunggu konfirmasi server; server juga menolak pengiriman ganda.
  const submitNow = useCallback(async () => {
    if (submitGuard.current) return;
    submitGuard.current = true;
    setSubmitting(true);
    try {
      await flush();
      await flushEvents();
      const res = await fetch(`/api/exam/sessions/${sessionId}/submit`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ clientId }) });
      const body = await readJson(res);
      if (!res.ok) throw new Error(body.error?.message ?? "Ujian gagal dikirim.");
      setSubmitted(true);
      savePending(sessionId, {});
    } catch (cause) {
      submitGuard.current = false;
      setSyncError(cause instanceof Error ? cause.message : "Ujian gagal dikirim.");
    } finally {
      setSubmitting(false);
    }
  }, [clientId, flush, flushEvents, sessionId]);

  // Otomatis dikumpulkan saat deadline server tercapai.
  useEffect(() => {
    if (timeUp && !submitGuard.current && !serverEnded) void submitNow();
  }, [timeUp, serverEnded, submitNow]);

  function pick(option: number) {
    if (finished) return;
    setAnswers((a) => ({ ...a, [cur]: option }));
    enqueue(cur, optionIdAt(cur, option), !!flags[cur], now);
  }

  function toggleFlag() {
    if (finished) return;
    const next = !flags[cur];
    setFlags((f) => ({ ...f, [cur]: next }));
    enqueue(cur, optionIdAt(cur, answers[cur]), next, now);
  }

  function go(n: number) {
    setCur(Math.min(total, Math.max(1, n)));
    setNavOpen(false);
  }

  const answeredCount = Object.keys(answers).length;
  const flaggedCount = Object.values(flags).filter(Boolean).length;
  const saving = pendingCount > 0 || submitting;

  if (finished) {
    return (
      <Finished
        exam={exam}
        timeUp={timeUp && !submitted}
        answered={answeredCount}
        total={total}
        leftCount={leftCount}
      />
    );
  }

  const question = exam.questions[cur - 1]!;
  const { level, points } = levelOf(cur);
  const isFlagged = !!flags[cur];

  const timerTone =
    remaining <= 60 ? "danger" : remaining <= 600 ? "warning" : "normal";
  const timerClass = {
    normal: "bg-canvas text-ink",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-danger",
  }[timerTone];

  const saveState = !online
    ? { text: "Offline — jawaban disimpan di perangkat", short: "Offline", color: "text-warning", dot: "bg-warning" }
    : syncError
      ? { text: "Belum tersimpan — dicoba lagi otomatis", short: "Gagal simpan", color: "text-danger", dot: "bg-danger" }
    : saving
      ? { text: "Menyimpan…", short: "Menyimpan…", color: "text-ink-muted", dot: "bg-ink-muted" }
      : { text: "Tersimpan", short: "Tersimpan", color: "text-success", dot: "bg-success" };

  return (
    <div className="flex min-h-screen flex-col pb-24 lg:pb-0">
      {/* Header lengket: timer selalu terlihat */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3 sm:px-6 lg:px-8">
          <ThemeLogo framed className="size-[38px] flex-none" />
          <span className="flex min-w-0 flex-[1_1_160px] flex-col">
            <span className="truncate text-[15px] font-semibold sm:text-base">
              {exam.subject} · {exam.level}
            </span>
            <span className="truncate text-xs text-ink-muted">{exam.eventName}</span>
          </span>

          <div className="flex w-full items-center gap-2.5 sm:w-auto">
            <span
              role="status"
              aria-live="polite"
              className={cx("mr-auto inline-flex items-center gap-1.5 text-[13px] font-bold sm:mr-0", saveState.color)}
            >
              <span className={cx("size-2 rounded-full", saveState.dot)} aria-hidden="true" />
              <span className="sm:hidden">{saveState.short}</span>
              <span className="hidden sm:inline">{saveState.text}</span>
            </span>
            <span
              className={cx(
                "tabular inline-flex min-h-11 items-center gap-2 rounded-xl px-3.5 text-base font-semibold sm:px-4 sm:text-lg",
                timerClass,
              )}
            >
              <Icon name="clock" size={18} />
              <span className="sr-only">Sisa waktu</span>
              <time>{formatClock(remaining)}</time>
            </span>
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="min-h-11 rounded-xl bg-brand-navy px-4 text-sm font-bold text-white hover:bg-[#1b1e33] sm:px-[18px]"
            >
              Kumpulkan
            </button>
          </div>
        </div>
        {timerTone !== "normal" && (
          <div
            role="alert"
            className={cx("px-4 py-2.5 text-[13px] font-bold sm:px-6 lg:px-8", timerClass)}
          >
            {timerTone === "danger"
              ? "Waktu tersisa kurang dari 1 menit. Jawaban yang sudah dipilih akan dikumpulkan otomatis."
              : "Waktu tersisa kurang dari 10 menit."}
          </div>
        )}
      </header>

      <div className="flex flex-1 flex-col items-start gap-5 px-4 pt-5 sm:px-6 lg:flex-row lg:px-8 lg:pt-6 lg:pb-8">
        {/* Soal */}
        <section
          aria-labelledby="judul-soal"
          className="flex w-full min-w-0 flex-1 flex-col gap-[22px] rounded-3xl border border-line bg-surface p-5 sm:p-7"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="judul-soal" className="text-sm font-semibold">
              Soal {cur} dari {total}
            </h2>
            <span className="rounded-full bg-brand-blue-soft px-2.5 py-1 text-xs font-bold text-brand-blue-deep">
              {level} · {points} poin
            </span>
            {isFlagged && (
              <span className="rounded-full bg-brand-lime px-2.5 py-1 text-xs font-bold text-brand-navy">
                Ragu-ragu
              </span>
            )}
          </div>

          <p id="teks-soal" className="max-w-[720px] text-base leading-[1.7] sm:text-lg">
            {question.text}
          </p>

          {question.images && question.images.length > 0 && (
            <div className="flex max-w-[720px] flex-col gap-3">
              {question.images.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element -- gambar privat dari route sesi ujian
                <img
                  key={src}
                  src={src}
                  alt={`Gambar soal ${cur}${question.images!.length > 1 ? ` (${i + 1})` : ""}`}
                  loading={i === 0 ? "eager" : "lazy"}
                  draggable={false}
                  className="h-auto max-h-[60vh] w-auto max-w-full rounded-2xl border border-line bg-surface object-contain"
                />
              ))}
            </div>
          )}

          <div
            role="radiogroup"
            aria-labelledby="teks-soal"
            className="flex max-w-[720px] flex-col gap-2.5"
          >
            {question.options.map((label, i) => {
              const checked = answers[cur] === i;
              const key = "ABCDE"[i];
              return (
                <label
                  key={`${cur}-${i}`}
                  className={cx(
                    "flex min-h-14 cursor-pointer items-center gap-3.5 rounded-[14px] border-2 px-4 py-2.5 text-[15px] transition has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-blue sm:text-base",
                    checked
                      ? "border-brand-blue bg-brand-blue-soft"
                      : "border-line bg-surface hover:border-line-strong",
                  )}
                >
                  <input
                    type="radio"
                    name={`soal-${cur}`}
                    value={i}
                    checked={checked}
                    onChange={() => pick(i)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={cx(
                      "flex size-8 flex-none items-center justify-center rounded-[10px] text-sm font-semibold",
                      checked ? "bg-brand-blue text-white" : "bg-canvas text-ink",
                    )}
                  >
                    {key}
                  </span>
                  <span className="flex min-w-0 flex-col gap-2">
                    <span>
                      <span className="sr-only">Opsi {key}: </span>
                      {label}
                    </span>
                    {question.optionImages?.[i] && (
                      // eslint-disable-next-line @next/next/no-img-element -- gambar privat dari route sesi ujian
                      <img
                        src={question.optionImages[i]!}
                        alt={`Gambar opsi ${key} soal ${cur}`}
                        draggable={false}
                        className="h-auto max-h-48 w-auto max-w-full rounded-xl border border-line bg-surface object-contain"
                      />
                    )}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-line-soft pt-[18px]">
            <button
              type="button"
              onClick={() => go(cur - 1)}
              disabled={cur === 1}
              className="hidden min-h-12 items-center gap-1.5 rounded-xl border border-line bg-surface px-5 text-sm font-bold hover:bg-canvas disabled:opacity-40 lg:inline-flex"
            >
              <Icon name="chevronLeft" size={18} /> Sebelumnya
            </button>
            <button
              type="button"
              onClick={() => toggleFlag()}
              aria-pressed={isFlagged}
              className={cx(
                "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 px-[18px] text-sm font-bold sm:w-auto",
                isFlagged
                  ? "border-brand-navy bg-brand-lime text-brand-navy"
                  : "border-line bg-surface hover:bg-canvas",
              )}
            >
              <Icon name="flag" size={18} />
              {isFlagged ? "Ditandai ragu-ragu" : "Tandai ragu-ragu"}
            </button>
            <button
              type="button"
              onClick={() => go(cur + 1)}
              disabled={cur === total}
              className="hidden min-h-12 items-center gap-1.5 rounded-xl bg-brand-blue px-[22px] text-sm font-bold text-white hover:bg-brand-blue-deep disabled:opacity-40 lg:inline-flex"
            >
              Selanjutnya <Icon name="chevronRight" size={18} />
            </button>
          </div>
        </section>

        {/* Navigator nomor: panel samping di desktop */}
        <aside className="sticky top-[88px] hidden w-[320px] flex-none flex-col gap-4 rounded-3xl border border-line bg-surface p-6 lg:flex">
          <Navigator
            total={total}
            cur={cur}
            answers={answers}
            flags={flags}
            answeredCount={answeredCount}
            onGo={go}
          />
        </aside>
      </div>

      {/* Bar bawah untuk HP & tablet */}
      <nav
        aria-label="Navigasi soal"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 border-t border-line bg-surface px-4 py-3 lg:hidden"
      >
        <button
          type="button"
          onClick={() => go(cur - 1)}
          disabled={cur === 1}
          aria-label="Soal sebelumnya"
          className="flex size-12 flex-none items-center justify-center rounded-xl border border-line disabled:opacity-40"
        >
          <Icon name="chevronLeft" />
        </button>
        <button
          type="button"
          onClick={() => setNavOpen(true)}
          aria-haspopup="dialog"
          className="tabular flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line text-sm font-bold"
        >
          Nomor soal · {answeredCount}/{total} dijawab
          {flaggedCount > 0 && (
            <span className="rounded-full bg-brand-lime px-2 py-0.5 text-xs text-brand-navy">
              {flaggedCount} ragu
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => go(cur + 1)}
          disabled={cur === total}
          aria-label="Soal selanjutnya"
          className="flex size-12 flex-none items-center justify-center rounded-xl bg-brand-blue text-white disabled:opacity-40"
        >
          <Icon name="chevronRight" />
        </button>
      </nav>

      <Modal open={navOpen} onClose={() => setNavOpen(false)} variant="sheet" title="Nomor soal">
        <Navigator
          total={total}
          cur={cur}
          answers={answers}
          flags={flags}
          answeredCount={answeredCount}
          onGo={go}
          onClose={() => setNavOpen(false)}
        />
      </Modal>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Kumpulkan ujian sekarang?"
      >
        <div className="flex flex-col gap-4">
          <span className="flex size-[52px] items-center justify-center rounded-2xl bg-brand-blue-soft text-brand-blue">
            <Icon name="clipboard" size={24} />
          </span>
          <h2 className="text-xl font-semibold">Kumpulkan ujian sekarang?</h2>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              { l: "Dijawab", v: answeredCount },
              { l: "Kosong", v: total - answeredCount },
              { l: "Ragu-ragu", v: flaggedCount },
            ].map((x) => (
              <div key={x.l} className="flex flex-col-reverse gap-0.5 rounded-xl bg-canvas p-3">
                <dt className="text-xs font-semibold text-ink-muted">{x.l}</dt>
                <dd className="tabular text-xl font-semibold">{x.v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm leading-relaxed text-ink-muted">
            Setelah dikumpulkan, jawaban tidak dapat diubah lagi. Soal kosong
            bernilai 0.
          </p>
          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="min-h-12 rounded-xl border border-line px-5 text-sm font-bold hover:bg-canvas"
            >
              Periksa lagi
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmOpen(false);
                void submitNow();
              }}
              className="min-h-12 rounded-xl bg-brand-navy px-5 text-sm font-bold text-white hover:bg-[#1b1e33]"
            >
              Ya, kumpulkan
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={showLeaveWarning}
        onClose={() => setShowLeaveWarning(false)}
        title="Kamu keluar dari halaman ujian"
        role="alertdialog"
      >
        <div className="flex flex-col gap-3.5">
          <span className="flex size-[52px] items-center justify-center rounded-2xl bg-warning-soft text-warning">
            <Icon name="warning" size={24} />
          </span>
          <h2 className="text-xl font-semibold">Kamu keluar dari halaman ujian</h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            Aktivitas ini tercatat sesuai aturan ujian ({leftCount}× keluar).
            Timer tetap berjalan dan jawabanmu tetap tersimpan.
          </p>
          <button
            type="button"
            autoFocus
            onClick={() => setShowLeaveWarning(false)}
            className="min-h-12 rounded-xl bg-brand-blue text-[15px] font-bold text-white hover:bg-brand-blue-deep"
          >
            Kembali mengerjakan
          </button>
        </div>
      </Modal>
    </div>
  );
}

function Navigator({
  total,
  cur,
  answers,
  flags,
  answeredCount,
  onGo,
  onClose,
}: {
  total: number;
  cur: number;
  answers: Record<number, number>;
  flags: Record<number, boolean>;
  answeredCount: number;
  onGo: (n: number) => void;
  onClose?: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">Nomor soal</h2>
        <span className="tabular ml-auto text-[13px] font-bold text-ink-muted">
          {answeredCount}/{total} dijawab
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup daftar nomor soal"
            className="-mr-2 flex size-11 items-center justify-center rounded-xl text-ink-muted hover:bg-canvas"
          >
            <Icon name="close" />
          </button>
        )}
      </div>
      <div className="grid grid-cols-6 gap-2">
        {Array.from({ length: total }, (_, k) => {
          const n = k + 1;
          const done = answers[n] !== undefined;
          const here = n === cur;
          const flag = !!flags[n];
          return (
            <button
              key={n}
              type="button"
              onClick={() => onGo(n)}
              aria-current={here ? "step" : undefined}
              aria-label={`Soal ${n}${done ? ", sudah dijawab" : ", belum dijawab"}${flag ? ", ditandai ragu-ragu" : ""}`}
              className={cx(
                "tabular relative h-11 rounded-[10px] border-2 text-sm font-bold",
                here
                  ? "border-brand-navy bg-surface text-ink"
                  : done
                    ? "border-brand-blue bg-brand-blue text-white"
                    : "border-line-strong bg-surface text-ink",
              )}
            >
              {n}
              {flag && (
                <span
                  aria-hidden="true"
                  className="absolute -top-[5px] -right-[5px] size-3 rounded-full border-2 border-brand-navy bg-brand-lime"
                />
              )}
            </button>
          );
        })}
      </div>
      <ul className="grid grid-cols-2 gap-2 border-t border-line-soft pt-3.5 text-xs text-ink-muted lg:grid-cols-1">
        <Legend swatch={<span className="size-4 rounded-[5px] bg-brand-blue" />}>Sudah dijawab</Legend>
        <Legend swatch={<span className="size-4 rounded-[5px] border-2 border-brand-navy bg-surface" />}>Sedang dibuka</Legend>
        <Legend swatch={<span className="size-3 rounded-full border-2 border-brand-navy bg-brand-lime" />}>Ditandai ragu-ragu</Legend>
        <Legend swatch={<span className="size-4 rounded-[5px] border border-line-strong bg-surface" />}>Belum dijawab</Legend>
      </ul>
    </div>
  );
}

function Legend({ swatch, children }: { swatch: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden="true" className="flex w-4 justify-center">
        {swatch}
      </span>
      {children}
    </li>
  );
}

/** Dialog modal berbasis <dialog> bawaan: fokus terkunci & tombol Escape. */
function Modal({
  open,
  onClose,
  title,
  role,
  variant = "center",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  role?: "alertdialog";
  variant?: "center" | "sheet";
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      role={role}
      aria-label={title}
      aria-describedby={titleId}
      onClose={onClose}
      onClick={(e) => {
        // Klik di latar (di luar konten) menutup dialog, kecuali peringatan.
        if (e.target === ref.current && role !== "alertdialog") onClose();
      }}
      className={cx(
        "bg-surface text-ink backdrop:bg-brand-navy/55",
        variant === "center"
          ? "m-auto w-[calc(100%-32px)] max-w-[440px] rounded-3xl p-6 sm:p-7"
          : "mx-0 mt-auto mb-0 w-full max-w-none rounded-t-3xl p-5 pb-8",
      )}
    >
      <span id={titleId} className="sr-only">
        {title}
      </span>
      {open && children}
    </dialog>
  );
}

function Finished({
  exam,
  timeUp,
  answered,
  total,
  leftCount,
}: {
  exam: ExamView;
  timeUp: boolean;
  answered: number;
  total: number;
  leftCount: number;
}) {
  // React Bits PaperConfetti: perayaan otomatis saat ujian selesai dikumpulkan.
  const confettiRef = useRef<PaperConfettiHandle>(null);
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden p-4 sm:p-6">
      <PaperConfetti
        ref={confettiRef}
        colors={["#3A4EFB", "#33A4FA", "#E3FF3B", "#252943", "#FFFFFF"]}
        count={200}
        finish="mixed"
      />
      <div className="flex w-full max-w-[480px] flex-col items-start gap-5 rounded-3xl border border-line bg-surface p-6 sm:p-8">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-success-soft text-success">
          <Icon name="check" size={28} />
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {timeUp ? "Waktu habis, ujian dikumpulkan" : "Ujian berhasil dikumpulkan"}
          </h1>
          <p className="text-sm leading-relaxed text-ink-muted">
            {exam.subject} · {exam.level}. Kamu menjawab{" "}
            <strong className="text-ink">
              {answered} dari {total}
            </strong>{" "}
            soal{leftCount > 0 ? `, dan tercatat ${leftCount}× keluar dari halaman ujian` : ""}.
            Hasil diumumkan H+1 di menu Hasil &amp; Sertifikat.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2.5 sm:flex-row">
          <ButtonLink href="/kompetisi" variant="navy" className="w-full sm:w-auto">
            Kembali ke Kompetisi Saya
          </ButtonLink>
          <Link
            href="/beranda"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line px-[18px] text-sm font-bold hover:bg-canvas"
          >
            Ke Beranda
          </Link>
          <button
            type="button"
            onClick={() => confettiRef.current?.cannons()}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-lime px-[18px] text-sm font-bold text-brand-navy hover:brightness-95"
          >
            Rayakan lagi
          </button>
        </div>
      </div>
    </main>
  );
}
