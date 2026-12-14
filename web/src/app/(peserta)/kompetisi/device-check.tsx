"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { Card } from "@/components/ui/primitives";

/*
 * Cek perangkat sungguhan (ringan, di browser):
 * - Koneksi: status online + waktu bolak-balik ke server (/api/time).
 * - Browser: fitur yang dipakai ruang ujian tersedia.
 * - Jam: selisih jam perangkat dengan jam server.
 */

type Level = "checking" | "ok" | "warn" | "fail";
type Result = { title: string; level: Level; note: string };

const MAX_CLOCK_SKEW_MS = 2_000;
const SLOW_RTT_MS = 1_500;

function browserCheck(): Result {
  const missing: string[] = [];
  if (typeof window.fetch !== "function") missing.push("fetch");
  if (typeof Intl === "undefined" || typeof Intl.DateTimeFormat !== "function") missing.push("Intl");
  try {
    window.localStorage.setItem("__ac_check", "1");
    window.localStorage.removeItem("__ac_check");
  } catch {
    missing.push("penyimpanan lokal");
  }
  if (typeof document.visibilityState !== "string") missing.push("Page Visibility");
  return missing.length === 0
    ? { title: "Browser didukung", level: "ok", note: "Fitur yang dibutuhkan ruang ujian tersedia" }
    : { title: "Browser kurang didukung", level: "fail", note: `Tidak tersedia: ${missing.join(", ")}. Gunakan Chrome/Edge/Firefox terbaru.` };
}

async function networkAndClock(): Promise<[Result, Result]> {
  if (!navigator.onLine) {
    return [
      { title: "Tidak ada koneksi internet", level: "fail", note: "Perangkat sedang offline" },
      { title: "Jam perangkat", level: "warn", note: "Tidak bisa dibandingkan saat offline" },
    ];
  }
  try {
    const t0 = Date.now();
    const res = await fetch("/api/time", { cache: "no-store" });
    const t1 = Date.now();
    if (!res.ok) throw new Error(String(res.status));
    const { serverNow } = (await res.json()) as { serverNow: string };
    const rtt = t1 - t0;
    const skew = Date.parse(serverNow) - (t0 + rtt / 2);
    const skewSec = Math.abs(skew) / 1000;
    return [
      rtt > SLOW_RTT_MS
        ? { title: "Koneksi lambat", level: "warn", note: `Waktu respons server ${rtt} ms` }
        : { title: "Koneksi internet baik", level: "ok", note: `Waktu respons server ${rtt} ms` },
      Math.abs(skew) <= MAX_CLOCK_SKEW_MS
        ? { title: "Jam perangkat sesuai", level: "ok", note: `Selisih dengan server ${skewSec.toFixed(1).replace(".", ",")} detik` }
        : {
            title: "Jam perangkat tidak sesuai",
            level: "warn",
            note: `Selisih ${skewSec.toFixed(0)} detik dengan server. Aktifkan pengaturan waktu otomatis. Timer ujian tetap mengikuti jam server.`,
          },
    ];
  } catch {
    return [
      { title: "Server tidak terjangkau", level: "fail", note: "Periksa koneksi internet lalu cek ulang" },
      { title: "Jam perangkat", level: "warn", note: "Tidak bisa dibandingkan dengan server" },
    ];
  }
}

const pending: Result[] = [
  { title: "Koneksi internet", level: "checking", note: "Memeriksa…" },
  { title: "Browser", level: "checking", note: "Memeriksa…" },
  { title: "Jam perangkat", level: "checking", note: "Memeriksa…" },
];

const levelStyle: Record<Level, { icon: IconName; className: string }> = {
  checking: { icon: "clock", className: "bg-canvas text-ink-muted" },
  ok: { icon: "check", className: "bg-success-soft text-success" },
  warn: { icon: "warning", className: "bg-warning-soft text-warning" },
  fail: { icon: "close", className: "bg-danger-soft text-danger" },
};

export function DeviceCheck() {
  const [results, setResults] = useState<Result[]>(pending);
  const checking = results.some((r) => r.level === "checking");

  const run = useCallback(async () => {
    setResults(pending);
    const [network, clock] = await networkAndClock();
    setResults([network, browserCheck(), clock]);
  }, []);

  useEffect(() => {
    // Pemeriksaan awal saat halaman dibuka (hasil diset setelah fetch selesai).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void run();
  }, [run]);

  return (
    <Card className="flex flex-col gap-3.5">
      <h2 className="text-[17px] font-bold">Cek perangkat</h2>
      <ul className="flex flex-col gap-3.5" aria-live="polite" aria-busy={checking}>
        {results.map((c, i) => (
          <li key={i} className="flex items-center gap-3">
            <span
              className={
                "flex size-8 flex-none items-center justify-center rounded-full " +
                levelStyle[c.level].className
              }
            >
              <Icon name={levelStyle[c.level].icon} size={16} />
            </span>
            <span className="flex flex-col">
              <span className="text-sm font-bold">{c.title}</span>
              <span className="text-xs text-ink-muted">{c.note}</span>
            </span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => void run()}
        disabled={checking}
        className="min-h-11 rounded-xl border-[1.5px] border-brand-blue bg-surface text-[13px] font-bold text-brand-blue-deep transition hover:bg-brand-blue-soft disabled:opacity-60"
      >
        {checking ? "Memeriksa…" : "Cek ulang"}
      </button>
    </Card>
  );
}
