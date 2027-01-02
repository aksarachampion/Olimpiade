"use client";

import Link from "next/link";
import { ThemeLogo } from "@/components/brand/theme-logo";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Mascot } from "@/components/brand/mascot";
import { Icon } from "@/components/ui/icon";
import { ButtonLink, cx } from "@/components/ui/primitives";
import PaperConfetti, { type PaperConfettiHandle } from "@/components/reactbits/PaperConfetti";
import { levelOf } from "@/lib/sample/ujian";
import { readJson } from "@/lib/read-json";
import { examQuestionMediaUrl, isQuestionMediaKey, mediaKeysOf } from "@/lib/question-media";
import { formatClock, nextClientSeq, remainingSeconds, secondsUntil, serverOffsetMs } from "@/lib/exam-clock";
import { blockedExamShortcut, EXAM_EVENT_TYPES, warningLevel, type ExamEventName } from "@/lib/exam-protection";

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
  /** Try Out: urutan subtes & tautan subtes berikutnya. */
  tryout: { order: number; total: number; nextHref: string | null; currentHref: string | null } | null;
  phase: "UPCOMING" | "OPEN" | "IN_PROGRESS" | "DONE" | "MISSED";
  session: { id: string; status: string; deadlineAt: string } | null;
  serverNow: string;
};

/** images/optionImages: URL gambar soal & opsi (route peserta yang memeriksa sesi). */
type ExamQuestion = { text: string; options: string[]; optionIds: string[]; images?: string[]; optionImages?: (string | null)[] };
type PaperBody = {
  subject: string;
  trackShown?: boolean;
  session: { serverNow: string; deadlineAt: string };
  questions: Array<{ number: number; content: string; media?: unknown; options: Array<{ id: string; content: string; mediaFileKey?: string | null }> }>;
  answers: Array<{ questionNumber: number; selectedOptionId: string | null; isFlagged: boolean }>;
};
export type ExamView = { subject: string; level: string; eventName: string; questions: ExamQuestion[]; irt: boolean; nextHref: string | null };

type PendingAnswer = { selectedOptionId: string | null; isFlagged: boolean; clientSeq: number };
type PendingExamEvent = { eventId: string; type: ExamEventName; at: string; payload?: Record<string, string | number | boolean> };

const pendingKey = (sessionId: string) => `ac-ujian-pending-${sessionId}`;
const pendingEventsKey = (sessionId: string) => `ac-ujian-events-${sessionId}`;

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

function loadPendingEvents(sessionId: string): PendingExamEvent[] {
  try {
    const raw = localStorage.getItem(pendingEventsKey(sessionId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((event): event is PendingExamEvent =>
      typeof event === "object" &&
      event !== null &&
      "eventId" in event &&
      typeof event.eventId === "string" &&
      "type" in event &&
      typeof event.type === "string" &&
      EXAM_EVENT_TYPES.includes(event.type as ExamEventName) &&
      "at" in event &&
      typeof event.at === "string",
    );
  } catch {
    return [];
  }
}

function savePendingEvents(sessionId: string, events: PendingExamEvent[]) {
  try {
    if (events.length === 0) localStorage.removeItem(pendingEventsKey(sessionId));
    else localStorage.setItem(pendingEventsKey(sessionId), JSON.stringify(events));
  } catch {
    // Telemetry remains queued in memory if browser storage is unavailable.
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
  const [clientId, setClientId] = useState("");
  const [offset, setOffset] = useState(() => serverOffsetMs(entry.serverNow, Date.now()));
  const [localNow, setLocalNow] = useState(() => Date.now());
  const [session, setSession] = useState(entry.session);
  const [view, setView] = useState<{ sessionId: string; deadlineAt: string; exam: ExamView; answers: Record<number, number>; flags: Record<number, boolean> } | null>(null);
  const [message, setMessage] = useState("");
  const [starting, setStarting] = useState(false);
  const startedRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setClientId(getClientId());
      } catch {
        setMessage("Penyimpanan sesi browser diperlukan untuk menjaga sesi ujian tetap aman.");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setLocalNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const startsIn = secondsUntil(entry.windowStartAt, offset, localNow);

  async function beginExam() {
    if (!clientId) return;
    setStarting(true);
    setMessage("");
    try {
      // Selalu lewat /api/exam/start, juga saat melanjutkan sesi: endpoint ini idempoten dan menjadikan
      // tab/perangkat ini klien aktif (DEC-24). Tanpa itu, tab baru (clientId baru di sessionStorage)
      // ditolak 409 saat menyimpan jawaban maupun mengumpulkan.
      const res = await fetch("/api/exam/start", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ registrationSubjectId: entry.registrationSubjectId, clientId, attemptId: crypto.randomUUID() }) });
      const body = await readJson<{ sessionId?: string }>(res);
      if (!res.ok) throw new Error(body.error?.message ?? "Ujian belum dapat dimulai.");
      const sessionId = body.sessionId ?? session?.id;
      if (!sessionId) throw new Error("Ujian belum dapat dimulai.");
      const paperRes = await fetch(`/api/exam/sessions/${sessionId}/paper?clientId=${encodeURIComponent(clientId)}`, { cache: "no-store" });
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
        exam: { subject: paper.subject, level: entry.level, eventName: entry.eventName, questions, irt: Boolean(paper.trackShown), nextHref: entry.tryout?.nextHref ?? null },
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
    if (!clientId || startedRef.current || view) return;
    if (entry.phase === "DONE" || entry.phase === "MISSED" || entry.tryout?.currentHref) return;
    if (!session && startsIn > 0) return;
    if (!session && !entry.packageReady) return;
    startedRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- memulai ujian mengikuti jadwal server.
    void beginExam();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dijalankan sekali saat jadwal tercapai.
  }, [clientId, startsIn, session, view, entry.phase, entry.packageReady]);

  if (view) {
    return <ExamRunning key={view.sessionId} exam={view.exam} sessionId={view.sessionId} clientId={clientId} deadlineAt={view.deadlineAt} offset0={offset} initialAnswers={view.answers} initialFlags={view.flags} />;
  }

  if (!clientId && !message) return <ExamNotice title="Menyiapkan sesi ujian" text="Mengamankan identitas sesi browser…" />;
  if (!clientId && message) return <ExamNotice title="Sesi browser tidak tersedia" text={message} action={<button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-xl bg-brand-blue px-5 text-sm font-bold text-white">Muat ulang</button>} />;
  if (entry.phase === "DONE") return <ExamNotice title="Ujian sudah selesai" text="Jawabanmu sudah dikumpulkan. Hasil diumumkan oleh panitia." action={entry.tryout?.nextHref ? <ButtonLink href={entry.tryout.nextHref} variant="navy">Lanjut ke subtes berikutnya</ButtonLink> : undefined} />;
  if (entry.tryout?.currentHref) return <ExamNotice title="Subtes belum tersedia" text="Selesaikan subtes sebelumnya terlebih dahulu." action={<ButtonLink href={entry.tryout.currentHref} variant="navy">Buka subtes saat ini</ButtonLink>} />;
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
  const [initialQueue] = useState(() => loadPending(sessionId));
  const [initialEvents] = useState(() => loadPendingEvents(sessionId));
  const [answers, setAnswers] = useState<Record<number, number>>(() => {
    const restored = { ...initialAnswers };
    for (const [number, answer] of Object.entries(initialQueue)) {
      const question = exam.questions[Number(number) - 1];
      const option = answer.selectedOptionId ? question?.optionIds.indexOf(answer.selectedOptionId) : -1;
      if (option !== undefined && option >= 0) restored[Number(number)] = option;
      else delete restored[Number(number)];
    }
    return restored;
  });
  const [flags, setFlags] = useState<Record<number, boolean>>(() => {
    const restored = { ...initialFlags };
    for (const [number, answer] of Object.entries(initialQueue)) {
      if (answer.isFlagged) restored[Number(number)] = true;
      else delete restored[Number(number)];
    }
    return restored;
  });
  const [offset, setOffset] = useState(offset0);
  const [serverDeadline, setServerDeadline] = useState(deadlineAt);
  const [serverEnded, setServerEnded] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [pendingCount, setPendingCount] = useState(() => Object.keys(initialQueue).length);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [leftCount, setLeftCount] = useState(0);
  const [showLeaveWarning, setShowLeaveWarning] = useState(false);
  const [eventWarning, setEventWarning] = useState<{ heading: string; detail: string } | null>(null);
  const [eventError, setEventError] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

  const queue = useRef<Record<number, PendingAnswer>>(initialQueue);
  const lastSeq = useRef(Math.max(0, ...Object.values(initialQueue).map((answer) => answer.clientSeq)));
  const flushing = useRef<Promise<boolean> | null>(null);
  const flushTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const submitGuard = useRef(false);
  const eventQueue = useRef<PendingExamEvent[]>(initialEvents);
  const lastShortcutAt = useRef<Partial<Record<ExamEventName, number>>>({});
  const wasFullscreen = useRef(false);
  const hiddenAt = useRef(0);

  const remaining = remainingSeconds(serverDeadline, offset, now);
  const timeUp = remaining <= 0;
  const finished = submitted || timeUp || !!serverEnded;

  // Timer berjalan tiap detik (dihitung dari deadline server + offset).
  useEffect(() => {
    if (finished) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [finished]);

  const recordEvent = useCallback((type: ExamEventName, payload?: PendingExamEvent["payload"]) => {
    const event: PendingExamEvent = { eventId: crypto.randomUUID(), type, at: new Date().toISOString(), ...(payload ? { payload } : {}) };
    eventQueue.current = [...eventQueue.current, event];
    savePendingEvents(sessionId, eventQueue.current);
    if (type === "VISIBILITY_HIDDEN") setLeftCount((count) => count + 1);
  }, [sessionId]);

  const flushEvents = useCallback(async () => {
    if (eventQueue.current.length === 0) return;
    const batch = eventQueue.current.slice(0, 50);
    try {
      const res = await fetch(`/api/exam/sessions/${sessionId}/events`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ clientId, events: batch }) });
      const body = await readJson<{
        processedEventIds: string[];
        newViolations: number;
        violationCount: number;
        reviewThreshold: number;
        reviewRequired: boolean;
        error?: { message?: string };
      }>(res);
      if (!res.ok) throw new Error(body.error?.message ?? "Aktivitas ujian belum terkirim.");
      const processed = new Set(body.processedEventIds);
      eventQueue.current = eventQueue.current.filter((event) => !processed.has(event.eventId));
      savePendingEvents(sessionId, eventQueue.current);
      setEventError("");
      if (body.newViolations > 0) {
        const level = warningLevel(body.violationCount, body.reviewThreshold);
        setEventWarning({
          heading: level === "first" ? "Peringatan pertama" : level === "repeat" ? `Peringatan lanjutan (${body.violationCount})` : "Sesi ditandai untuk pemeriksaan admin",
          detail: level === "review"
            ? "Aktivitas ini akan ditinjau panitia. Kamu tetap dapat mengerjakan ujian; tidak ada diskualifikasi otomatis."
            : "Aktivitas tercatat. Timer tetap berjalan dan jawaban tetap tersimpan.",
        });
      }
    } catch (cause) {
      setEventError(cause instanceof Error ? cause.message : "Aktivitas ujian belum terkirim; akan dicoba lagi.");
    }
  }, [clientId, sessionId]);

  // Kirim jawaban tertunda ke server. Berurutan, idempoten (clientSeq), dan dicoba ulang bila gagal.
  const flush = useCallback(async () => {
    if (flushing.current) return flushing.current;
    if (Object.keys(queue.current).length === 0) return true;
    const pending = (async () => {
      let success = false;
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
              return false;
            }
            throw new Error(body?.error?.message ?? "Jawaban belum tersimpan.");
          }
          // Hapus hanya bila belum digantikan oleh perubahan baru selama pengiriman.
          if (queue.current[qn] === item) delete queue.current[qn];
        }
        setSyncError("");
        success = Object.keys(queue.current).length === 0;
      } catch (cause) {
        setSyncError(cause instanceof Error ? cause.message : "Jawaban belum tersimpan; dicoba lagi otomatis.");
      } finally {
        savePending(sessionId, queue.current);
        setPendingCount(Object.keys(queue.current).length);
      }
      return success;
    })();
    flushing.current = pending;
    const success = await pending;
    flushing.current = null;
    return success;
  }, [clientId, sessionId]);

  const scheduleFlush = useCallback(() => {
    clearTimeout(flushTimer.current);
    flushTimer.current = setTimeout(() => void flush(), 400);
  }, [flush]);

  // Autosave berkala sebagai cadangan (jika ada yang tertinggal) + saat kembali online.
  useEffect(() => {
    if (finished) return;
    const id = setInterval(() => void flush(), 5000);
    const onOnline = () => { setOnline(true); recordEvent("RECONNECT"); void flushEvents(); void flush(); };
    const onOffline = () => { setOnline(false); recordEvent("OFFLINE"); };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [finished, flush, flushEvents, recordEvent]);

  // Sinkron status & deadline dari server (perpanjangan, sesi ditutup, dsb.).
  useEffect(() => {
    if (finished) return;
    const poll = async () => {
      try {
        const res = await fetch(`/api/exam/sessions/${sessionId}/status?clientId=${encodeURIComponent(clientId)}`, { cache: "no-store" });
          const body = await readJson<{ serverNow: string; deadlineAt: string; status: string; error?: { message?: string } }>(res);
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
  }, [clientId, finished, sessionId]);

  // Peserta meninggalkan tab: dicatat; peringatan saat kembali.
  useEffect(() => {
    if (finished) return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now();
        recordEvent("VISIBILITY_HIDDEN");
      } else {
        recordEvent("VISIBILITY_VISIBLE");
        setShowLeaveWarning(true);
      }
    };
    const onBlur = () => recordEvent("WINDOW_BLUR");
    const onFocus = () => recordEvent("WINDOW_FOCUS");
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onPageHide = () => {
      if (Date.now() - hiddenAt.current > 1000) recordEvent("PAGE_LEAVE");
      const batch = eventQueue.current.slice(0, 50);
      if (batch.length > 0) {
        const body = new Blob([JSON.stringify({ clientId, events: batch })], { type: "application/json" });
        navigator.sendBeacon(`/api/exam/sessions/${sessionId}/events`, body);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const editable = target instanceof HTMLElement &&
        (target.isContentEditable || Boolean(target.closest('textarea, select, input:not([type="radio"]), [contenteditable="true"]')));
      if (editable) return;
      const type = blockedExamShortcut(event.key, event.ctrlKey, event.metaKey);
      if (!type) return;
      event.preventDefault();
      lastShortcutAt.current[type] = Date.now();
      recordEvent(type, { shortcut: `${event.metaKey ? "META" : "CTRL"}+${event.key.toUpperCase()}` });
    };
    const onFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      if (wasFullscreen.current && !active && document.visibilityState === "visible") recordEvent("FULLSCREEN_EXIT");
      wasFullscreen.current = active;
      setFullscreen(active);
    };
    wasFullscreen.current = Boolean(document.fullscreenElement);
    setFullscreen(wasFullscreen.current);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    if (navigator.onLine) void flushEvents();
    else recordEvent("OFFLINE");
    const flushId = setInterval(() => void flushEvents(), 5000);
    return () => {
      clearInterval(flushId);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, [clientId, finished, flushEvents, recordEvent, sessionId]);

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
      const saved = await flush();
      if (!saved || Object.keys(queue.current).length > 0) {
        throw new Error("Masih ada jawaban yang belum tersimpan. Periksa koneksi lalu coba kumpulkan lagi.");
      }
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
    if (finished || submitting) return;
    setAnswers((a) => ({ ...a, [cur]: option }));
    enqueue(cur, optionIdAt(cur, option), !!flags[cur], now);
  }

  function toggleFlag() {
    if (finished || submitting) return;
    const next = !flags[cur];
    setFlags((f) => ({ ...f, [cur]: next }));
    enqueue(cur, optionIdAt(cur, answers[cur]), next, now);
  }

  function go(n: number) {
    setCur(Math.min(total, Math.max(1, n)));
    setNavOpen(false);
  }

  // Event IRT: catat soal yang benar-benar ditampilkan (dikirim ulang bila sebelumnya gagal).
  const shownSent = useRef(new Set<number>());
  useEffect(() => {
    if (!exam.irt || finished || shownSent.current.has(cur)) return;
    const send = () =>
      fetch(`/api/exam/sessions/${sessionId}/shown`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ clientId, numbers: [cur] }) })
        .then((res) => { if (res.ok) shownSent.current.add(cur); })
        .catch(() => {});
    void send();
  }, [clientId, cur, exam.irt, finished, sessionId]);

  // Try Out: setelah subtes terkirim (manual maupun waktu habis), langsung pindah ke subtes berikutnya.
  const closedByServer = serverEnded === "SUBMITTED" || serverEnded === "SCORED";
  useEffect(() => {
    if (!exam.nextHref || !(submitted || closedByServer)) return;
    const id = window.setTimeout(() => window.location.assign(exam.nextHref!), 1500);
    return () => window.clearTimeout(id);
  }, [closedByServer, exam.nextHref, submitted]);

  const answeredCount = Object.keys(answers).length;
  const flaggedCount = Object.values(flags).filter(Boolean).length;
  // Semua soal sudah dijawab → tombol Kumpulkan berubah hijau agar peserta tahu bisa mengumpulkan.
  const allAnswered = total > 0 && answeredCount >= total;
  const isLast = cur === total;
  const saving = pendingCount > 0 || submitting;

  if (finished) {
    return (
      <Finished
        sessionId={sessionId}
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

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.fullscreenEnabled) await document.documentElement.requestFullscreen();
      else setSyncError("Browser ini tidak mendukung mode layar penuh.");
    } catch {
      setSyncError("Browser tidak mengizinkan perubahan mode layar penuh.");
    }
  };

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
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-pressed={fullscreen}
              className="min-h-11 rounded-xl border border-line px-3 text-xs font-bold hover:bg-canvas sm:text-sm"
            >
              {fullscreen ? "Keluar layar penuh" : "Layar penuh"}
            </button>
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
              className={cx(
                "inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white sm:px-[18px]",
                allAnswered ? "bg-success hover:brightness-95" : "bg-brand-navy hover:bg-[#1b1e33]",
              )}
            >
              {allAnswered && <Icon name="check" size={16} strokeWidth={2.5} />}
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

      {(eventWarning || eventError) && (
        <aside role={eventWarning ? "alert" : "status"} className="mx-4 mt-4 flex items-start justify-between gap-3 rounded-2xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning sm:mx-6 lg:mx-8">
          <span>
            {eventWarning && <><b>{eventWarning.heading}</b><br />{eventWarning.detail}</>}
            {eventError && <span>{eventWarning ? " " : ""}{eventError}</span>}
          </span>
          {eventWarning && <button type="button" onClick={() => setEventWarning(null)} aria-label="Tutup peringatan" className="flex size-8 flex-none items-center justify-center rounded-full hover:bg-warning/10"><Icon name="close" size={16} /></button>}
        </aside>
      )}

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
            {!exam.irt && (
              <span className="rounded-full bg-brand-blue-soft px-2.5 py-1 text-xs font-bold text-brand-blue-deep">
                {level} · {points} poin
              </span>
            )}
            {isFlagged && (
              <span className="rounded-full bg-brand-lime px-2.5 py-1 text-xs font-bold text-brand-navy">
                Ragu-ragu
              </span>
            )}
          </div>

          <div
            className="select-none"
            onCopy={(event) => {
              event.preventDefault();
              if (Date.now() - (lastShortcutAt.current.COPY_ATTEMPT ?? 0) > 500) recordEvent("COPY_ATTEMPT");
            }}
            onCut={(event) => {
              event.preventDefault();
              if (Date.now() - (lastShortcutAt.current.CUT_ATTEMPT ?? 0) > 500) recordEvent("CUT_ATTEMPT");
            }}
            onPaste={(event) => {
              event.preventDefault();
              if (Date.now() - (lastShortcutAt.current.PASTE_ATTEMPT ?? 0) > 500) recordEvent("PASTE_ATTEMPT");
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              recordEvent("CONTEXT_MENU_ATTEMPT");
            }}
            onDragStart={(event) => {
              event.preventDefault();
              recordEvent("DRAG_ATTEMPT");
            }}
          >
            <p id="teks-soal" className="max-w-[720px] text-base leading-[1.7] sm:text-lg">
              {question.text}
            </p>

            {question.images && question.images.length > 0 && (
              <div className="mt-5 flex max-w-[720px] flex-col gap-3">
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
              className="mt-5 flex max-w-[720px] flex-col gap-2.5"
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
                      disabled={submitting}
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
              disabled={submitting}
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
            {isLast ? (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className={cx(
                  "hidden min-h-12 items-center gap-1.5 rounded-xl px-[22px] text-sm font-bold text-white lg:inline-flex",
                  allAnswered ? "bg-success hover:brightness-95" : "bg-brand-navy hover:bg-[#1b1e33]",
                )}
              >
                <Icon name="check" size={18} strokeWidth={2.5} /> Kumpulkan
              </button>
            ) : (
              <button
                type="button"
                onClick={() => go(cur + 1)}
                className="hidden min-h-12 items-center gap-1.5 rounded-xl bg-brand-blue px-[22px] text-sm font-bold text-white hover:bg-brand-blue-deep lg:inline-flex"
              >
                Selanjutnya <Icon name="chevronRight" size={18} />
              </button>
            )}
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
        {isLast ? (
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            aria-label="Kumpulkan jawaban"
            className={cx(
              "flex size-12 flex-none items-center justify-center rounded-xl text-white",
              allAnswered ? "bg-success" : "bg-brand-navy",
            )}
          >
            <Icon name="check" strokeWidth={2.5} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => go(cur + 1)}
            aria-label="Soal selanjutnya"
            className="flex size-12 flex-none items-center justify-center rounded-xl bg-brand-blue text-white"
          >
            <Icon name="chevronRight" />
          </button>
        )}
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

/** Masukan opsional setelah ujian: teks bebas. Tidak wajib diisi. */
function FeedbackForm({ sessionId }: { sessionId: string }) {
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const send = async (event: { preventDefault(): void }) => {
    event.preventDefault();
    if (!message.trim()) { setError("Tulis masukan dulu."); return; }
    setState("sending");
    setError("");
    try {
      const res = await fetch(`/api/exam/sessions/${sessionId}/feedback`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ message: message.trim() }),
      });
      const body = await readJson(res);
      if (!res.ok) throw new Error(body.error?.message ?? "Masukan gagal dikirim.");
      setState("sent");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Masukan gagal dikirim.");
      setState("idle");
    }
  };
  if (state === "sent") {
    return (
      <p className="flex w-full items-center gap-2 rounded-2xl bg-success-soft px-4 py-3 text-sm font-semibold text-success">
        <Icon name="check" size={18} /> Terima kasih, masukanmu sudah terkirim.
      </p>
    );
  }
  return (
    <form onSubmit={send} className="flex w-full flex-col gap-3 rounded-2xl border border-line p-4">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-bold">Masukkan feedback <span className="font-medium text-ink-muted">(opsional)</span></span>
        <span className="text-xs text-ink-muted">Bagaimana pengalamanmu mengerjakan ujian ini?</span>
      </div>
      <textarea
        aria-label="Feedback"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        maxLength={2000}
        rows={3}
        placeholder="Tulis kesan, kendala, atau saran untuk panitia…"
        className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand-blue"
      />
      {error && <p className="text-xs font-semibold text-danger">{error}</p>}
      <button
        type="submit"
        disabled={state === "sending"}
        className="inline-flex min-h-11 items-center justify-center self-start rounded-xl bg-brand-blue px-[18px] text-sm font-bold text-white hover:bg-brand-blue-deep disabled:opacity-50"
      >
        {state === "sending" ? "Mengirim…" : "Kirim feedback"}
      </button>
    </form>
  );
}

function Finished({
  sessionId,
  exam,
  timeUp,
  answered,
  total,
  leftCount,
}: {
  sessionId: string;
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
        <Mascot pose="sorak" alt="Aksa bersorak" sizes="220px" className="aksa-hidup w-48 self-center sm:w-56" />
        <div className="flex flex-col gap-2">
          <p className="text-base font-bold text-brand-blue-deep">Kerja bagus, Champion! Kamu sudah menyelesaikan tantangan ini!</p>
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
        <FeedbackForm sessionId={sessionId} />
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
