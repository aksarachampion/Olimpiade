"use client";

import { useSyncExternalStore } from "react";

/** Zona waktu eksplisit (WIB), tidak mengikuti zona waktu perangkat pengguna. */
const TIME_ZONE = "Asia/Jakarta";

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const dateFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

// Snapshot per detik: hanya berubah tiap detik, sehingga render tidak berlebihan.
function subscribe(onChange: () => void) {
  const id = window.setInterval(onChange, 1000);
  return () => window.clearInterval(id);
}
const getSnapshot = () => Math.floor(Date.now() / 1000);
// Server dan render hidrasi pertama memakai nilai kosong yang sama, sehingga tidak ada hydration mismatch.
const getServerSnapshot = () => null;

/** Jam digital WIB (HH:mm:ss, 24 jam) dengan tanggal lengkap dalam bahasa Indonesia. */
export function WibClock({ className = "" }: { className?: string }) {
  const seconds = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const now = seconds === null ? null : new Date(seconds * 1000);

  return (
    <div
      className={`flex flex-col items-start gap-0.5 rounded-2xl border border-line bg-surface px-4 py-2.5 text-left sm:items-end sm:text-right ${className}`}
      aria-live="off"
    >
      <span className="tabular text-[22px] font-semibold leading-none tracking-tight text-ink" suppressHydrationWarning>
        {now ? `${timeFormat.format(now)} WIB` : "--:--:-- WIB"}
      </span>
      <span className="text-xs font-medium text-ink-muted" suppressHydrationWarning>
        {now ? dateFormat.format(now) : " "}
      </span>
    </div>
  );
}
