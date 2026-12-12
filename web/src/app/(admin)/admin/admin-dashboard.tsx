"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { Card, cx } from "@/components/ui/primitives";
import { EventRegistrationChart } from "./event-registration-chart";
import { Icon, type IconName } from "@/components/ui/icon";
import { formatNumber } from "@/lib/sample-data";
import {
  formatRupiah,
  periodData,
  periods,
  type Kpi,
  type Period,
} from "@/lib/sample/admin";

const kpiIcon: Record<Kpi["key"], IconName> = {
  pendaftar: "user",
  vip: "card",
  pendapatan: "qr",
  peserta: "clipboard",
};

export function AdminDashboard() {
  const [period, setPeriod] = useState<Period>("harian");
  const data = periodData[period];
  const compareLabel = periods.find((p) => p.key === period)!.compareLabel;
  const panelId = useId();

  return (
    <div className="flex flex-col gap-5">
      <PeriodTabs value={period} onChange={setPeriod} panelId={panelId} />

      <div id={panelId} role="tabpanel" aria-label={`Ringkasan ${period}`} className="flex flex-col gap-5">
        <section aria-label="Indikator utama" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {/* Analisis pendapatan dihapus dari dashboard utama; data keuangan tetap ada di modul lain. */}
          {/* Pembayaran VIP lunas dihapus dari dashboard; data pembayaran tetap ada di modul Pembayaran. */}
          {data.kpis.filter((k) => k.key !== "pendapatan" && k.key !== "vip").map((k) => (
            <KpiCard key={k.key} kpi={k} compareLabel={compareLabel} />
          ))}
        </section>

        {/* Grafik total pendaftar per event, data langsung dari database. */}
        <EventRegistrationChart />
      </div>
    </div>
  );
}

/* ---------- Segmented control ---------- */

function PeriodTabs({
  value,
  onChange,
  panelId,
}: {
  value: Period;
  onChange: (p: Period) => void;
  panelId: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const reduce = useReducedMotion();

  const onKey = (e: KeyboardEvent, i: number) => {
    let next = i;
    if (e.key === "ArrowRight") next = (i + 1) % periods.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + periods.length) % periods.length;
    else return;
    e.preventDefault();
    onChange(periods[next].key);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label="Periode data"
      className="flex self-start rounded-2xl border border-line bg-surface p-1"
    >
      {periods.map((p, i) => {
        const active = p.key === value;
        return (
          <button
            key={p.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={panelId}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(p.key)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx(
              "relative min-h-11 rounded-xl px-4 text-sm font-bold transition-colors sm:px-5",
              active ? "text-white" : "text-ink-muted hover:text-ink",
            )}
          >
            {active && (
              <motion.span
                layoutId="admin-period-pill"
                className="absolute inset-0 rounded-xl bg-brand-navy"
                transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative">{p.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- KPI ---------- */

function AnimatedNumber({ value, format }: { value: number; format: Kpi["format"] }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) =>
    format === "rupiah" ? formatRupiah(Math.round(v)) : formatNumber(Math.round(v)),
  );

  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { duration: 0.8, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [value, reduce, mv]);

  return <motion.span>{text}</motion.span>;
}

function KpiCard({ kpi, compareLabel }: { kpi: Kpi; compareLabel: string }) {
  const up = kpi.change > 0;
  const flat = kpi.change === 0;
  return (
    <Card className="flex flex-col gap-3 rounded-[20px] p-5 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-ink-muted">{kpi.label}</span>
        <span className="flex size-9 items-center justify-center rounded-xl bg-brand-blue-soft text-brand-blue">
          <Icon name={kpiIcon[kpi.key]} size={18} />
        </span>
      </div>
      <span className="tabular truncate text-[26px] leading-tight font-semibold">
        <AnimatedNumber value={kpi.value} format={kpi.format} />
      </span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={`${kpi.change}-${compareLabel}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="text-xs text-ink-muted"
        >
          {flat ? (
            <span className="font-bold">Belum ada ujian</span>
          ) : (
            <span className={cx("font-bold", up ? "text-success" : "text-danger")}>
              {up ? "▲" : "▼"} {Math.abs(kpi.change).toLocaleString("id-ID")}%
            </span>
          )}{" "}
          {!flat && compareLabel}
        </motion.span>
      </AnimatePresence>
    </Card>
  );
}

