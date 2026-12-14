import type { ReactNode } from "react";
import { PageTransition } from "@/components/motion/page-transition";
import Link from "next/link";
import { ThemeLogo } from "@/components/brand/theme-logo";
import { dictionaries } from "@/components/landing/i18n";
import { HeroFloats, PhoneMockup } from "@/components/landing/hero-visual";

const t = dictionaries.id;

/**
 * Tata letak halaman masuk dan daftar, mengikuti mockup: teks di kiri,
 * kartu form di tengah, dan mockup HP beserta kartu mengambang di kanan.
 */
export function AuthShell({
  headline,
  accent,
  sub,
  children,
}: {
  headline: [string, string];
  accent: string;
  sub: string;
  children: ReactNode;
}) {
  return (
    <PageTransition selector="[data-anim]" className="lp isolate relative min-h-screen overflow-hidden bg-[#f6f8fc] text-[#14183a] dark:bg-[#080f35] dark:text-[#F8FAFC]">
      {/* Latar sama dengan landing page, plus kurva biru di pojok bawah. */}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(1100px_560px_at_90%_0%,#e4edfd_0,transparent_60%),radial-gradient(800px_520px_at_0%_100%,#e6f8f3_0,transparent_55%)] dark:bg-[radial-gradient(ellipse_at_70%_38%,rgba(12,175,219,0.22),transparent_35%),radial-gradient(ellipse_at_17%_40%,rgba(28,64,230,0.32),transparent_45%),linear-gradient(115deg,#080d2c_0%,#10195c_54%,#0b1240_100%)]" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(rgba(20,24,58,0.10)_1px,transparent_1px)] [background-size:18px_18px] opacity-60 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)] dark:bg-[radial-gradient(rgba(255,255,255,0.09)_1px,transparent_1px)]" />
      <svg aria-hidden="true" viewBox="0 0 1600 900" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 -z-10 h-full w-full">
        <path d="M0 760 C 220 640, 420 860, 700 800 S 1100 700, 1600 820 L1600 900 L0 900 Z" className="fill-[#e3ebff] dark:fill-[#111b4a]" />
        <path d="M0 830 C 260 760, 520 900, 820 860 S 1250 780, 1600 900" fill="none" strokeWidth="2" className="stroke-[#c9d6ff] dark:stroke-[rgba(80,221,187,0.35)]" />
      </svg>

      {/* Header minimalis: hanya logo, yang tetap bisa diklik untuk kembali ke landing page. */}
      <Link data-anim href="/" aria-label="Aksara Champion" className="absolute top-5 left-6 z-10 flex items-center gap-3 sm:left-12">
        <ThemeLogo className="size-11" />
        <span className="flex flex-col text-[15px] leading-tight">
          <span className="text-[16px] font-semibold">Aksara</span>
          <span className="font-semibold opacity-70">Champion</span>
        </span>
      </Link>

      <div className="relative z-10 mx-auto grid min-h-screen w-[min(1440px,92vw)] grid-cols-[minmax(0,1fr)] items-center gap-8 py-24 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-12 lg:py-20 2xl:grid-cols-[minmax(0,1fr)_440px_minmax(0,1fr)]">
        <div data-anim className="relative flex w-full min-w-0 flex-col items-start gap-5 lg:order-1">
          <span className="inline-flex h-9 items-center gap-2.5 rounded-full border border-[#dfe4ef] bg-white/80 px-4 text-[14px] font-medium dark:border-[rgba(80,110,220,0.35)] dark:bg-[#111b4a] dark:text-[#F8FAFC]">
            <span className="relative size-2.5 rounded-full bg-[#18b8a0] dark:bg-[#50DDBB]" />
            {t.hero.badge}
          </span>
          <h1 className="relative text-[clamp(2.1rem,3.4vw,3.25rem)] leading-[1.08] whitespace-normal font-bold tracking-[-0.045em]">
            <span className="block">{headline[0]}</span>
            <span className="block">{headline[1]}</span>
            <span className="relative block w-fit bg-gradient-to-r from-[#3a4efb] via-[#2f8df5] to-[#18b8a0] bg-clip-text text-transparent dark:from-[#62e4d4] dark:via-[#44c6ed] dark:to-[#4288ff]">
              {accent}
              <svg aria-hidden="true" viewBox="0 0 300 14" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full overflow-visible fill-none stroke-[#18b8a0] dark:stroke-[#e3ff3b]" strokeWidth="3" strokeLinecap="round">
                <path d="M2 9 C60 3 150 2 298 8" />
              </svg>
            </span>
          </h1>
          <p className="w-full max-w-[440px] text-[16px] leading-[1.65] text-[#5b6075] dark:text-[#A8B2CC]">{sub}</p>
        </div>

        <div data-anim className="relative w-full min-w-0 lg:order-2">
          <div className="rounded-[32px] bg-gradient-to-b from-[#b9c6ff] via-[#7f97ff] to-[#b7e9e0] p-[1.5px] shadow-[0_30px_80px_-20px_rgba(20,30,60,0.22)] dark:from-[rgba(80,110,220,0.5)] dark:via-[rgba(80,110,220,0.2)] dark:to-[rgba(80,221,187,0.25)] dark:shadow-[0_30px_80px_-20px_rgba(0,0,0,0.6),0_0_60px_-12px_rgba(51,164,250,0.25)]">
            <div className="rounded-[30.5px] bg-gradient-to-b from-white to-[#f7f9ff] px-6 py-7 sm:px-9 sm:py-8 dark:bg-none dark:bg-[#151d48] dark:text-[#F8FAFC]">
              {children}
            </div>
          </div>
        </div>

        <div className="relative hidden h-[min(66vh,560px)] min-h-[440px] items-center justify-center lg:order-3 2xl:flex">
          <div className="relative flex h-full w-full items-center justify-center">
            <div aria-hidden="true" className="absolute left-1/2 top-1/2 h-[220px] w-[460px] -translate-x-1/2 -translate-y-1/2 rotate-[-18deg] rounded-[50%] border border-[#33a4fa]/50 dark:border-cyan-300/60" />
            <span aria-hidden="true" className="lp-bob absolute left-[18%] top-[6%] size-3 rounded-full border border-[#33a4fa] bg-transparent dark:border-cyan-300" />
            <span aria-hidden="true" className="lp-bob absolute right-[6%] bottom-[12%] size-2.5 rounded-full bg-[#18b8a0] dark:bg-[#e3ff3b]" style={{ "--fd": "-2s" } as React.CSSProperties} />
            <div className="scale-[1.05]">
              <PhoneMockup t={t} />
            </div>
            <HeroFloats t={t} />
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
