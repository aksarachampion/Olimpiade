"use client";

import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/primitives";
import { formatNumber } from "@/lib/sample-data";
import { readJson } from "@/lib/read-json";

type EventTotal = { id: string; name: string; eventStartAt: string | null; total: number };

const REFRESH_MS = 60_000;
const BAR_SLOT = 112;
const CHART_H = 240;
const TOP = 28;
const BOTTOM = 56;

/** Grafik batang total pendaftar per event + garis tren; data dari /api/admin/dashboard/event-registrations. */
export function EventRegistrationChart() {
  const [events, setEvents] = useState<EventTotal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch("/api/admin/dashboard/event-registrations", { cache: "no-store", signal });
    const body = await readJson<{ events: EventTotal[] }>(response);
    if (!response.ok) throw new Error(body.error?.message ?? "Data pendaftar per event gagal dimuat.");
    setEvents(body.events);
    setError("");
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const run = () => load(controller.signal).catch((cause: unknown) => {
      if (cause instanceof Error && cause.name !== "AbortError") setError(cause.message);
    }).finally(() => setLoading(false));
    run();
    const timer = window.setInterval(run, REFRESH_MS);
    window.addEventListener("focus", run);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", run);
    };
  }, [load]);

  const width = Math.max(560, events.length * BAR_SLOT + 40);
  const max = Math.max(1, ...events.map((e) => e.total));
  const plotH = CHART_H - TOP - BOTTOM;
  const x = (i: number) => 20 + i * BAR_SLOT + BAR_SLOT / 2;
  const y = (value: number) => TOP + plotH - (value / max) * plotH;
  const grandTotal = events.reduce((sum, e) => sum + e.total, 0);

  return (
    <Card className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Total pendaftar per event</h2>
          <p className="text-xs text-ink-muted">Seluruh pendaftar (Gratis & VIP), diurutkan dari tanggal event terbaru.</p>
        </div>
        {events.length > 0 && <span className="tabular text-sm font-semibold text-ink-muted">{formatNumber(grandTotal)} pendaftar</span>}
      </div>

      {error && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
      {loading && events.length === 0 && !error && <p className="py-10 text-center text-sm text-ink-muted">Memuat data…</p>}
      {!loading && events.length === 0 && !error && (
        <p className="py-10 text-center text-sm text-ink-muted">Belum ada event. Grafik akan tampil setelah event dibuat.</p>
      )}

      {events.length > 0 && (
        <div className="overflow-x-auto">
          <svg
            role="img"
            aria-label="Grafik batang total pendaftar per event"
            viewBox={`0 0 ${width} ${CHART_H}`}
            width={width}
            height={CHART_H}
            className="block"
          >
            {[0, 0.5, 1].map((t) => (
              <g key={t}>
                <line x1={0} x2={width} y1={y(max * t)} y2={y(max * t)} className="stroke-line" strokeDasharray="4 4" />
                <text x={4} y={y(max * t) - 4} className="fill-ink-muted text-[10px]">{formatNumber(Math.round(max * t))}</text>
              </g>
            ))}
            {events.map((e, i) => (
              <g key={e.id}>
                <title>{`${e.name}: ${formatNumber(e.total)} pendaftar`}</title>
                <rect
                  x={x(i) - 28}
                  y={y(e.total)}
                  width={56}
                  height={Math.max(0, TOP + plotH - y(e.total))}
                  rx={8}
                  className="fill-brand-blue"
                />
                <text x={x(i)} y={y(e.total) - 8} textAnchor="middle" className="fill-ink tabular text-[12px] font-semibold">
                  {formatNumber(e.total)}
                </text>
                <text x={x(i)} y={CHART_H - 26} textAnchor="middle" className="fill-ink text-[11px] font-medium">
                  {e.name.length > 16 ? `${e.name.slice(0, 15)}…` : e.name}
                </text>
              </g>
            ))}
            {events.length > 1 && (
              <polyline
                points={events.map((e, i) => `${x(i)},${y(e.total)}`).join(" ")}
                fill="none"
                strokeWidth={2.5}
                strokeLinejoin="round"
                className="stroke-ink"
              />
            )}
            {events.map((e, i) => (
              <circle key={`dot-${e.id}`} cx={x(i)} cy={y(e.total)} r={4} className="fill-surface stroke-ink" strokeWidth={2} />
            ))}
          </svg>
        </div>
      )}
    </Card>
  );
}
