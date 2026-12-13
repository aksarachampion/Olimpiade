"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Icon, type IconName } from "@/components/ui/icon";
import { ButtonLink, cx } from "@/components/ui/primitives";
import { EXAM_OPENS_BEFORE_MINUTES, type JourneyExam } from "@/lib/sample-data";

/*
 * Status perjalanan peserta — 7 langkah mengikuti flowchart klien:
 * FC-01/02 Akun & profil → FC-04 Event & buku panduan → Pilih mapel →
 * Pembayaran VIP / syarat gratis (registrations → ACTIVE) → FC-07 Ujian →
 * Selesai ujian → FC-08 Hasil & sertifikat (H+1).
 */

/* ---------------- Waktu sekarang (tiap detik, null di server) ---------------- */

function subscribeSecond(cb: () => void) {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
}
const nowSnapshot = () => Math.floor(Date.now() / 1000) * 1000;
const serverSnapshot = () => null;
const useNow = () =>
  useSyncExternalStore(subscribeSecond, nowSnapshot, serverSnapshot);

/* ---------------- Format tanggal (WIB) ---------------- */

const tz = { timeZone: "Asia/Jakarta" } as const;
const fmtDay = new Intl.DateTimeFormat("id-ID", {
  weekday: "long",
  day: "numeric",
  month: "short",
  year: "numeric",
  ...tz,
});
const fmtShort = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  ...tz,
});
const fmtTime = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  ...tz,
});
const time = (ms: number) => fmtTime.format(ms).replace(":", ".") + " WIB";
const DAY = 86_400_000;

/* ---------------- Model ---------------- */

type Exam = JourneyExam & { start: number; end: number };
type StepState = "done" | "current" | "waiting" | "pending";
type Preview = "auto" | "bayar" | "ujian" | "selesai" | "hasil";

export type JourneyData = {
  profileCompletedAt: string;
  eventChosenAt: string;
  subjectsChosenAt: string;
  registeredAt: string;
  registrationType: "VIP" | "FREE";
  registrationState: "verified" | "pending";
  exams: JourneyExam[];
};

type Step = {
  key: string;
  title: string;
  icon: IconName;
  state: StepState;
  detail: string;
};

function prepare(exams: JourneyExam[]): Exam[] {
  return exams
    .map((e) => {
      const start = new Date(e.startsAt).getTime();
      return { ...e, start, end: start + e.durationMinutes * 60_000 };
    })
    .sort((a, b) => a.start - b.start);
}

function buildSteps(
  d: JourneyData,
  exams: Exam[],
  now: number | null,
  verified: boolean,
): { steps: Step[]; resultsAt: number } {
  const first = exams[0];
  const last = exams[exams.length - 1];
  const resultsAt = last.end + DAY; // pengumuman H+1
  const done = now === null ? 0 : exams.filter((e) => now >= e.end).length;
  const inExam =
    now !== null &&
    now >= first.start - EXAM_OPENS_BEFORE_MINUTES * 60_000 &&
    now < last.end;
  const finished = now !== null && now >= last.end;
  const published = now !== null && now >= resultsAt;
  const vip = d.registrationType === "VIP";

  const steps: Step[] = [
    {
      key: "akun",
      title: "Akun & profil",
      icon: "user",
      state: "done",
      detail: `Lengkap · ${fmtShort.format(new Date(d.profileCompletedAt))}`,
    },
    {
      key: "event",
      title: "Event & buku panduan",
      icon: "book",
      state: "done",
      detail: `Dibaca · ${fmtShort.format(new Date(d.eventChosenAt))}`,
    },
    {
      key: "mapel",
      title: "Pilih mapel",
      icon: "clipboard",
      state: "done",
      detail: `${exams.length} mapel dipilih`,
    },
    {
      key: "bayar",
      title: vip ? "Pembayaran VIP" : "Syarat gratis",
      icon: vip ? "qr" : "shield",
      state: verified ? "done" : "waiting",
      detail: verified
        ? vip
          ? `Lunas via QRIS · ${fmtShort.format(new Date(d.registeredAt))}`
          : "Disetujui panitia"
        : vip
          ? "Menunggu pembayaran"
          : "Ditinjau panitia",
    },
    {
      key: "ujian",
      title: "Ujian",
      icon: "clock",
      state: !verified
        ? "pending"
        : finished
          ? "done"
          : inExam
            ? "current"
            : "pending",
      detail: finished
        ? `${exams.length}/${exams.length} mapel dikerjakan`
        : inExam
          ? `Berlangsung · ${done}/${exams.length} selesai`
          : `Mulai ${fmtShort.format(first.start)}`,
    },
    {
      key: "selesai",
      title: "Selesai ujian",
      icon: "check",
      state: finished ? "done" : "pending",
      detail: finished
        ? `Ditutup ${fmtShort.format(last.end)}`
        : `Ujian terakhir ${fmtShort.format(last.start)}`,
    },
    {
      key: "hasil",
      title: "Hasil & sertifikat",
      icon: "medal",
      state: published ? "done" : finished ? "current" : "pending",
      detail: published
        ? "Hasil & sertifikat tersedia"
        : `Diumumkan ${fmtShort.format(resultsAt)}`,
    },
  ];
  return { steps, resultsAt };
}

/** Waktu tiruan untuk pratinjau tahap (hanya untuk demo ke klien). */
function previewNow(p: Exclude<Preview, "auto" | "bayar">, exams: Exam[]) {
  const first = exams[0];
  const last = exams[exams.length - 1];
  if (p === "ujian") return first.start + 10 * 60_000;
  if (p === "selesai") return last.end + 2 * 3_600_000;
  return last.end + DAY + 3_600_000;
}

/* ---------------- Komponen utama ---------------- */

function JourneyPanelInner({
  data,
  aside,
}: {
  data: JourneyData;
  aside: ReactNode;
}) {
  const realNow = useNow();
  const [preview, setPreview] = useState<Preview>("auto");
  const exams = prepare(data.exams);

  const verified =
    preview === "bayar" ? false : data.registrationState === "verified";
  const now =
    preview === "auto" || preview === "bayar"
      ? realNow
      : previewNow(preview, exams);
  const { steps, resultsAt } = buildSteps(data, exams, now, verified);

  return (
    <>
      <StatusTracker steps={steps} preview={preview} onPreview={setPreview} />
      <section className="grid gap-5 xl:grid-cols-[2fr_1fr]">
        <ExamHero
          now={now}
          exams={exams}
          verified={verified}
          vip={data.registrationType === "VIP"}
          resultsAt={resultsAt}
        />
        {aside}
      </section>
    </>
  );
}

/* ---------------- Status bar 7 langkah ---------------- */

function StatusTracker({
  steps,
  preview,
  onPreview,
}: {
  steps: Step[];
  preview: Preview;
  onPreview: (p: Preview) => void;
}) {
  const reduce = useReducedMotion();
  const doneCount = steps.filter((s) => s.state === "done").length;
  const activeIndex = steps.findIndex((s) => s.state !== "done");
  const current = activeIndex === -1 ? null : steps[activeIndex];
  // Garis terisi sampai titik terakhir yang selesai (+ setengah bila ada langkah berjalan).
  const fill = Math.min(
    1,
    (Math.max(0, doneCount - 1) +
      (current && current.state !== "pending" ? 0.5 : 0)) /
      (steps.length - 1),
  );
  const pct = Math.round((doneCount / steps.length) * 100);

  return (
    <section
      aria-labelledby="status-title"
      className="rounded-[28px] bg-surface p-5 shadow-[0_1px_2px_rgba(37,41,67,0.04),0_8px_24px_rgba(37,41,67,0.04)] sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <ProgressRing value={pct} />
          <div className="flex flex-col gap-0.5">
            <h2
              id="status-title"
              className="text-lg font-semibold tracking-tight"
            >
              Perjalanan lombamu
            </h2>
            <p className="text-sm text-ink-muted">
              {doneCount} dari {steps.length} langkah selesai
              {current && (
                <>
                  {" · "}
                  <span className="font-medium text-ink">
                    Sekarang: {current.title}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>
        <PreviewSwitch value={preview} onChange={onPreview} />
      </div>

      {/* Desktop/tablet: stepper horizontal */}
      <ol className="relative mt-7 hidden grid-cols-7 gap-1 md:grid">
        <span
          aria-hidden
          className="absolute top-[21px] right-[7.14%] left-[7.14%] h-[3px] rounded-full bg-line"
        />
        <motion.span
          aria-hidden
          className="absolute top-[21px] left-[7.14%] h-[3px] rounded-full bg-success"
          initial={false}
          animate={{ width: `${(85.72 * fill).toFixed(2)}%` }}
          transition={
            reduce
              ? { duration: 0 }
              : { type: "spring", stiffness: 110, damping: 22 }
          }
        />
        {steps.map((s, i) => (
          <li
            key={s.key}
            aria-current={
              s.state === "current" || s.state === "waiting"
                ? "step"
                : undefined
            }
            className="relative flex flex-col items-center gap-2 px-1 text-center"
          >
            <StepDot state={s.state} icon={s.icon} index={i + 1} />
            <span
              className={cx(
                "text-[13px] leading-tight font-semibold",
                s.state === "pending" ? "text-ink-muted" : "text-ink",
              )}
            >
              {s.title}
            </span>
            <StepDetail step={s} />
          </li>
        ))}
      </ol>

      {/* HP: daftar vertikal agar teks tidak terpotong */}
      <ol className="relative mt-6 flex flex-col md:hidden">
        {steps.map((s, i) => (
          <li
            key={s.key}
            aria-current={
              s.state === "current" || s.state === "waiting"
                ? "step"
                : undefined
            }
            className="relative flex gap-3.5 pb-5 last:pb-0"
          >
            {i < steps.length - 1 && (
              <span
                aria-hidden
                className={cx(
                  "absolute top-11 bottom-0 left-[21px] w-[3px] rounded-full",
                  s.state === "done" ? "bg-success" : "bg-line",
                )}
              />
            )}
            <StepDot state={s.state} icon={s.icon} index={i + 1} />
            <span className="flex min-w-0 flex-col gap-0.5 pt-1.5">
              <span
                className={cx(
                  "text-sm font-semibold",
                  s.state === "pending" ? "text-ink-muted" : "text-ink",
                )}
              >
                {s.title}
              </span>
              <StepDetail step={s} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StepDetail({ step }: { step: Step }) {
  return (
    <>
      <span
        className={cx(
          "text-xs leading-snug",
          step.state === "done" && "text-success",
          step.state === "current" && "font-medium text-brand-blue-deep",
          step.state === "waiting" && "font-medium text-warning",
          step.state === "pending" && "text-ink-muted",
        )}
      >
        {step.detail}
      </span>
      <span className="sr-only">
        {
          {
            done: "selesai",
            current: "sedang berjalan",
            waiting: "menunggu tindakan",
            pending: "belum dimulai",
          }[step.state]
        }
      </span>
    </>
  );
}

function StepDot({
  state,
  icon,
  index,
}: {
  state: StepState;
  icon: IconName;
  index: number;
}) {
  const reduce = useReducedMotion();
  const base =
    "relative z-10 flex size-11 flex-none items-center justify-center rounded-full transition-colors";
  if (state === "done")
    return (
      <span
        className={cx(
          base,
          "bg-success text-white shadow-[0_6px_16px_rgba(22,163,74,0.25)]",
        )}
      >
        <Icon name="check" size={20} />
      </span>
    );
  if (state === "current" || state === "waiting") {
    const blue = state === "current";
    return (
      <span
        className={cx(
          base,
          blue ? "bg-brand-blue text-white" : "bg-warning text-white",
        )}
      >
        {!reduce && (
          <motion.span
            aria-hidden
            className={cx(
              "absolute inset-0 rounded-full",
              blue ? "bg-brand-blue" : "bg-warning",
            )}
            animate={{ scale: [1, 1.5], opacity: [0.4, 0] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: "easeOut" }}
          />
        )}
        <Icon name={icon} size={20} className="relative" />
      </span>
    );
  }
  return (
    <span
      className={cx(
        base,
        "border-2 border-line bg-surface text-[13px] font-semibold text-ink-muted",
      )}
    >
      {index}
    </span>
  );
}

function ProgressRing({ value }: { value: number }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <span
      className="relative flex size-14 flex-none items-center justify-center"
      aria-hidden
    >
      <svg viewBox="0 0 56 56" className="absolute inset-0 -rotate-90">
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          strokeWidth="5"
          className="stroke-line"
        />
        <motion.circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          strokeWidth="5"
          strokeLinecap="round"
          className="stroke-success"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - value / 100) }}
          transition={{ type: "spring", stiffness: 90, damping: 20 }}
        />
      </svg>
      <span className="tabular text-[13px] font-semibold">{value}%</span>
    </span>
  );
}

/** Pratinjau tahap untuk demo ke klien. Bukan fitur produksi. */
function PreviewSwitch({
  value,
  onChange,
}: {
  value: Preview;
  onChange: (p: Preview) => void;
}) {
  const options: { key: Preview; label: string }[] = [
    { key: "auto", label: "Hari ini" },
    { key: "bayar", label: "Belum bayar" },
    { key: "ujian", label: "Hari ujian" },
    { key: "selesai", label: "Selesai" },
    { key: "hasil", label: "Hasil" },
  ];
  return (
    <div className="flex max-w-full flex-col gap-1.5">
      <span className="text-[11px] font-medium tracking-wide text-ink-muted uppercase">
        Pratinjau demo
      </span>
      <div
        role="radiogroup"
        aria-label="Pratinjau tahap (demo)"
        className="flex max-w-full overflow-x-auto rounded-full bg-canvas p-1 [scrollbar-width:none]"
      >
        {options.map((o) => {
          const active = value === o.key;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.key)}
              className={cx(
                "relative min-h-9 flex-none rounded-full px-3 text-xs font-medium whitespace-nowrap transition-colors",
                active ? "text-white" : "text-ink-muted hover:text-ink",
              )}
            >
              {active && (
                <motion.span
                  layoutId="preview-pill"
                  className="absolute inset-0 rounded-full bg-brand-navy"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                />
              )}
              <span className="relative">{o.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- Hero: langkah berikutnya + hitung mundur ---------------- */

function ExamHero({
  now,
  exams,
  verified,
  vip,
  resultsAt,
}: {
  now: number | null;
  exams: Exam[];
  verified: boolean;
  vip: boolean;
  resultsAt: number;
}) {
  const shell =
    "bg-hero-gradient relative flex min-h-[300px] flex-col gap-5 overflow-hidden rounded-[28px] p-6 text-white sm:p-8";
  const next = now === null ? exams[0] : exams.find((e) => now < e.end);

  let content: ReactNode;

  if (!verified) {
    // Langkah 4 belum selesai: arahkan ke pembayaran / syarat.
    content = (
      <HeroBody
        badge="Langkah berikutnya"
        title={
          vip
            ? "Selesaikan pembayaran VIP"
            : "Lengkapi syarat pendaftaran gratis"
        }
        text={
          vip
            ? "Bayar dengan QRIS agar pendaftaranmu langsung aktif dan mapel terkunci untukmu."
            : "Unggah syarat pendaftaran. Panitia akan meninjau sebelum pendaftaran aktif."
        }
        actions={
          <ButtonLink
            href="/event/daftar"
            variant="lime"
            className="min-h-12 px-6"
          >
            {vip ? "Bayar sekarang" : "Lengkapi syarat"}{" "}
            <Icon name="arrowRight" size={18} />
          </ButtonLink>
        }
      />
    );
  } else if (!next) {
    const published = now !== null && now >= resultsAt;
    content = (
      <HeroBody
        badge={published ? "Hasil sudah diumumkan" : "Semua ujian selesai"}
        title={
          published
            ? "Hasil dan sertifikatmu sudah siap"
            : `Kerja bagus! ${exams.length} mapel sudah kamu kerjakan.`
        }
        text={
          published
            ? "Lihat nilai, peringkat, dan unduh sertifikat atau piagammu."
            : `Ranking dan nilai diumumkan ${fmtDay.format(resultsAt)}.`
        }
        actions={
          <>
            <ButtonLink
              href={published ? "/hasil" : "/pengumuman"}
              variant="lime"
              className="min-h-12 px-6"
            >
              {published ? "Lihat hasil ujian" : "Lihat pengumuman"}{" "}
              <Icon name="arrowRight" size={18} />
            </ButtonLink>
            {published && (
              <ButtonLink
                href="/sertifikat"
                variant="outlineLight"
                className="min-h-12"
              >
                Unduh sertifikat
              </ButtonLink>
            )}
          </>
        }
      />
    );
  } else {
    const opensAt = next.start - EXAM_OPENS_BEFORE_MINUTES * 60_000;
    const running = now !== null && now >= next.start;
    const open = now !== null && now >= opensAt;
    const left =
      now === null
        ? null
        : Math.max(0, (running ? next.end : next.start) - now);
    const order = exams.indexOf(next) + 1;

    content = (
      <>
        <HeroBody
          badge={
            running
              ? "Ujian sedang berlangsung"
              : open
                ? "Ruang ujian sudah dibuka"
                : `Ujian berikutnya · ${order} dari ${exams.length}`
          }
          live={running}
          title={next.name}
          text={`${fmtDay.format(next.start)} · ${time(next.start)} · ${next.durationMinutes} menit · 30 soal`}
        />
        <Countdown
          left={left}
          label={running ? "Sisa waktu ujian" : "Dimulai dalam"}
        />
        <div className="relative mt-auto flex flex-wrap items-center gap-2.5">
          {open ? (
            <ButtonLink
              href={`/ujian/${next.code}`}
              variant="lime"
              className="min-h-12 px-6"
            >
              Masuk ruang ujian <Icon name="arrowRight" size={18} />
            </ButtonLink>
          ) : (
            <span className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white/12 px-4 text-sm text-white/90">
              <Icon name="lock" size={16} /> Ruang ujian dibuka {time(opensAt)}
            </span>
          )}
          <Link
            href="/kompetisi#panduan"
            className="inline-flex min-h-12 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-white underline-offset-4 hover:underline"
          >
            Cek kesiapan perangkat <Icon name="arrowRight" size={16} />
          </Link>
        </div>
      </>
    );
  }

  return (
    <div className={shell}>
      <span
        aria-hidden
        className="absolute -top-16 -right-10 size-56 rounded-full bg-white/12"
      />
      <span
        aria-hidden
        className="absolute right-32 -bottom-[70px] size-40 rounded-full bg-white/10"
      />
      {content}
    </div>
  );
}

function HeroBody({
  badge,
  title,
  text,
  actions,
  live = false,
}: {
  badge: string;
  title: string;
  text: string;
  actions?: ReactNode;
  live?: boolean;
}) {
  return (
    <>
      <span className="relative flex items-center gap-2 self-start rounded-full bg-brand-lime px-3 py-1 text-xs font-semibold text-brand-navy">
        {live && (
          <span className="size-2 animate-pulse rounded-full bg-danger" />
        )}
        {badge}
      </span>
      <div className="relative flex max-w-[640px] flex-col gap-2">
        <h2 className="text-[26px] leading-tight font-semibold tracking-tight sm:text-[34px]">
          {title}
        </h2>
        <p className="text-sm leading-relaxed text-white/85 sm:text-[15px]">
          {text}
        </p>
      </div>
      {actions && (
        <div className="relative mt-auto flex flex-wrap items-center gap-2.5">
          {actions}
        </div>
      )}
    </>
  );
}

function Countdown({ left, label }: { left: number | null; label: string }) {
  const units = [
    { v: left === null ? null : Math.floor(left / DAY), l: "hari" },
    { v: left === null ? null : Math.floor(left / 3_600_000) % 24, l: "jam" },
    { v: left === null ? null : Math.floor(left / 60_000) % 60, l: "menit" },
    { v: left === null ? null : Math.floor(left / 1000) % 60, l: "detik" },
  ];
  return (
    <div className="relative flex flex-col gap-2">
      <span className="text-xs font-medium text-white/75">{label}</span>
      <div className="flex flex-wrap gap-2" role="timer" aria-label={label}>
        {units.map((u) => (
          <span
            key={u.l}
            className="flex min-w-[66px] flex-col items-center rounded-2xl bg-white/15 px-2 py-2.5 backdrop-blur-sm sm:min-w-[76px]"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={u.v ?? "x"}
                initial={{ y: -8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 8, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="tabular text-2xl font-semibold sm:text-[28px]"
              >
                {u.v === null ? "--" : String(u.v).padStart(2, "0")}
              </motion.span>
            </AnimatePresence>
            <span className="text-[11px] font-medium text-white/80">{u.l}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Tanpa ujian aktif: tampilkan kartu sederhana (tidak memanggil logika jadwal yang membutuhkan minimal satu ujian). */
export function JourneyPanel({ data, aside }: { data: JourneyData; aside: ReactNode }) {
  if (data.exams.length === 0) {
    return (
      <section className="flex min-h-[300px] flex-col justify-center gap-3 rounded-[28px] border border-line bg-surface p-6 sm:p-8">
        <h2 className="text-xl font-bold">Belum ada ujian</h2>
        <p className="text-sm leading-relaxed text-ink-muted">Jadwal ujian akan muncul di sini setelah pendaftaran mapelmu aktif.</p>
        {aside}
      </section>
    );
  }
  return <JourneyPanelInner data={data} aside={aside} />;
}
