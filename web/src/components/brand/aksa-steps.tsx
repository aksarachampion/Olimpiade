"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { cx } from "@/components/ui/primitives";
import { Mascot } from "./mascot";

/** Saat hasil belum sesuai harapan: ikut sedih, bangkit, lalu memberi langkah berikutnya. */
export function AksaSteps({ focus, href }: { focus: string; href?: string }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timers = [window.setTimeout(() => setStep(still ? 2 : 1), still ? 0 : 2600), window.setTimeout(() => setStep(2), still ? 0 : 5200)];
    return () => timers.forEach(window.clearTimeout);
  }, []);

  const steps = [
    { pose: "sedih", line: "Yah, belum sesuai harapan ya." },
    { pose: "bangkit", line: "Gapapa, kita latihan bareng!" },
    { pose: "langkah", line: `Mulai dari ${focus} dulu yuk!` },
  ] as const;

  return (
    <div className="flex items-center gap-3 rounded-3xl bg-brand-blue-soft p-3 sm:gap-5 sm:p-4">
      {/* Ketiga pose menempati sel yang sama supaya tinggi kartu tidak melompat. */}
      <div aria-hidden="true" className="grid w-24 flex-none items-end sm:w-32">
        {steps.map((s, i) => (
          <Mascot key={s.pose} pose={s.pose} sizes="128px" className={cx("w-full transition-opacity duration-500 [grid-area:1/1]", i === step ? "opacity-100" : "opacity-0")} />
        ))}
      </div>
      <div className="flex min-w-0 flex-col items-start gap-2">
        <p aria-live="polite" className="text-sm leading-snug font-bold sm:text-base">{steps[step].line}</p>
        {href && (
          <Link href={href} className={cx("inline-flex min-h-10 items-center rounded-full bg-brand-blue px-4 text-[13px] font-bold text-white", step < 2 && "invisible")}>
            Lihat pembahasan
          </Link>
        )}
      </div>
    </div>
  );
}
