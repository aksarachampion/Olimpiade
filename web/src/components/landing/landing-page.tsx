"use client";

import "./landing.css";
import Link from "next/link";
import { LEGAL_PATHS } from "@/lib/legal";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/icon";
import { ThemeToggle } from "@/components/theme-toggle";
import { ThemeLogo } from "@/components/brand/theme-logo";
import { AksaEmote } from "@/components/brand/aksa-emote";
import { Mascot } from "@/components/brand/mascot";
import { getAdminWhatsAppHref } from "@/lib/admin-whatsapp";
import { GlowCursorLayer } from "./glow-cursor-layer";
import { dictionaries, type LandingDict } from "./i18n";
import { Countdown, FLOAT, HeroFloats } from "./hero-visual";
import { SmoothScroll } from "./smooth-scroll";
import { useLang } from "./use-lang";

/* ---------- token warna (terang / gelap) ---------- */
const INK = "text-[#14183a] dark:text-white";
const MUTED = "text-[#5b6075] dark:text-white/65";
const CARD = "rounded-[24px] border border-[#e6e8f2] bg-white shadow-[0_1px_2px_rgba(20,24,58,0.04),0_12px_32px_-18px_rgba(20,24,58,0.18)] dark:border-white/[0.08] dark:bg-white/[0.04] dark:shadow-none";
const KICKER = "text-[13px] font-semibold tracking-wide text-[#3a4efb] uppercase dark:text-[#62e4d4]";
const H2 = `text-[clamp(1.7rem,3.2vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.035em] ${INK}`;
const BTN_PRIMARY = "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#14183a] px-6 text-[14px] font-semibold text-white shadow-[0_10px_24px_-10px_rgba(20,24,58,0.6)] transition duration-300 hover:-translate-y-0.5 hover:bg-black dark:bg-white dark:text-[#101949] dark:hover:bg-[#eef2ff]";
const BTN_GHOST = "inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#c9cfdd] px-6 text-[14px] font-semibold text-[#14183a] transition duration-300 hover:-translate-y-0.5 hover:bg-white dark:border-white/25 dark:text-white dark:hover:bg-white/10";

/* ---------- ikon kecil ---------- */
function Logo() {
  return (
    <Link href="/" aria-label="Aksara Champion" className="flex items-center gap-2.5">
      <ThemeLogo className="size-9" />
      <span className={`flex flex-col text-[14px] leading-[1.1] ${INK}`}><b className="font-semibold tracking-tight">Aksara</b><span className="text-[13px] opacity-70">Champion</span></span>
    </Link>
  );
}

/* ---------- reveal & counter ---------- */
function useReveal(rootRef: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.classList.add("lp-ready");
    const io = new IntersectionObserver(
      (entries) => entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          io.unobserve(entry.target);
        }
      }),
      { threshold: 0.15, rootMargin: "0px 0px -6% 0px" },
    );
    root.querySelectorAll(".rv").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [rootRef]);
}

function CountUp({ value, suffix = "" }: { value: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min((now - start) / 1400, 1);
        el.textContent = `${Math.round(value * (1 - Math.pow(1 - p, 3)))}${suffix}`;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [value, suffix]);
  return <span ref={ref} className="tabular">{value}{suffix}</span>;
}

/* ---------- bar pengumuman + navbar ---------- */
const BAR_KEY = "ac-announce-closed";
const barListeners = new Set<() => void>();
function subscribeBar(cb: () => void) {
  barListeners.add(cb);
  return () => barListeners.delete(cb);
}
function readBarClosed() {
  try {
    return sessionStorage.getItem(BAR_KEY) === "1";
  } catch {
    return false;
  }
}

function FlagId() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-[18px] overflow-hidden rounded-full ring-1 ring-black/10">
      <rect width="20" height="10" fill="#e5252a" /><rect y="10" width="20" height="10" fill="#fff" />
    </svg>
  );
}

function FlagEn() {
  return (
    <svg aria-hidden="true" viewBox="0 0 60 60" className="size-[18px] overflow-hidden rounded-full ring-1 ring-black/10">
      <rect width="60" height="60" fill="#012169" />
      <path d="M0 0l60 60M60 0L0 60" stroke="#fff" strokeWidth="12" />
      <path d="M0 0l60 60M60 0L0 60" stroke="#c8102e" strokeWidth="5" />
      <path d="M30 0v60M0 30h60" stroke="#fff" strokeWidth="18" />
      <path d="M30 0v60M0 30h60" stroke="#c8102e" strokeWidth="10" />
    </svg>
  );
}

function AnnounceBar({ t }: { t: LandingDict }) {
  const closed = useSyncExternalStore(subscribeBar, readBarClosed, () => false);
  if (closed) return null;

  const close = () => {
    try {
      sessionStorage.setItem(BAR_KEY, "1");
    } catch {}
    barListeners.forEach((listener) => listener());
  };

  return (
    <div className="lp-nav relative z-40 bg-[#2f3fd9] text-white dark:bg-[#141c55]">
      <div className="mx-auto flex w-[min(1180px,92vw)] items-center gap-4 py-3">
        <p className="hidden flex-none text-[14px] font-medium text-white/90 md:block">{t.announce.lead}</p>
        <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto [scrollbar-width:none] md:flex-wrap md:justify-end [&::-webkit-scrollbar]:hidden">
          {t.announce.items.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="inline-flex h-8 flex-none items-center rounded-full border border-white/35 px-4 text-[12px] font-semibold tracking-wide whitespace-nowrap uppercase transition hover:border-white hover:bg-white hover:text-[#2f3fd9]"
            >
              {item.label}
            </a>
          ))}
        </div>
        <button
          type="button"
          onClick={close}
          aria-label={t.announce.close}
          className="flex size-8 flex-none items-center justify-center rounded-full bg-white/15 transition hover:bg-white/25"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  );
}

function Navbar({ t, lang, setLang }: { t: LandingDict; lang: "id" | "en"; setLang: (lang: "id" | "en") => void }) {
  const [stuck, setStuck] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 60);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const links = [
    ["#tentang", t.nav.about],
    ["#keunggulan", t.nav.features],
    ["#jenjang", t.nav.levels],
    ["#cara-ikut", t.nav.steps],
    ["#faq", t.nav.faq],
  ] as const;

  const langOption = (code: "id" | "en") => (
    <button
      type="button"
      onClick={() => setLang(code)}
      aria-pressed={lang === code}
      className={`flex h-9 items-center gap-2 rounded-full px-3 text-[13px] font-semibold uppercase transition ${lang === code ? `border border-[#dfe4ef] bg-white shadow-sm dark:border-white/15 dark:bg-white/10 ${INK}` : `border border-transparent ${MUTED} hover:text-[#14183a] dark:hover:text-white`}`}
    >
      {code}
      {code === "id" ? <FlagId /> : <FlagEn />}
    </button>
  );

  return (
    <>
      <AnnounceBar t={t} />
      <header className={`lp-nav sticky top-0 z-50 border-b bg-[#f6f8fc]/95 transition-[border-color,box-shadow] duration-300 dark:bg-[#080f36]/95 ${stuck || open ? "border-[#e6e8f2] shadow-[0_10px_30px_-20px_rgba(20,30,60,0.4)] dark:border-white/10" : "border-transparent"}`}>
        <div className="mx-auto flex h-[76px] w-[min(1180px,92vw)] items-center justify-between gap-4">
          <Logo />
          <nav aria-label="Utama" className="hidden items-center gap-9 lg:flex">
            {links.map(([href, label]) => (
              <a key={href} href={href} className="text-[15px] font-medium text-[#3b3f5c] transition-colors hover:text-[#3a4efb] dark:text-white/75 dark:hover:text-white">
                {label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <div role="group" aria-label={t.nav.langLabel} className="hidden items-center gap-1 sm:flex">
              {langOption("id")}
              {langOption("en")}
            </div>
            <button
              type="button"
              onClick={() => setLang(lang === "id" ? "en" : "id")}
              aria-label={t.nav.langLabel}
              className="flex size-9 items-center justify-center rounded-full border border-[#dfe4ef] sm:hidden dark:border-white/15"
            >
              {lang === "id" ? <FlagId /> : <FlagEn />}
            </button>
            <ThemeToggle className={`flex size-9 items-center justify-center rounded-full border border-[#dfe4ef] transition hover:bg-white active:scale-95 dark:border-white/15 dark:hover:bg-white/10 ${INK}`} />
            <Link href="/login" className={`hidden h-11 items-center px-3 text-[15px] font-semibold transition-colors hover:text-[#3a4efb] md:inline-flex ${INK}`}>{t.nav.login}</Link>
            <Link href="/register" className="hidden h-11 items-center rounded-full bg-[#3a4efb] px-6 text-[15px] font-semibold text-white shadow-[0_10px_24px_-10px_rgba(58,78,251,0.8)] transition hover:bg-[#2f3fd9] md:inline-flex">{t.nav.register}</Link>
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-label={open ? t.nav.close : t.nav.menu}
              className={`flex size-9 items-center justify-center rounded-full lg:hidden ${INK}`}
            >
              <Icon name={open ? "close" : "menu"} size={20} />
            </button>
          </div>
        </div>
        {open && (
          <div className="border-t border-[#e6e8f2] lg:hidden dark:border-white/10">
            <nav aria-label="Menu seluler" className="mx-auto flex w-[min(1180px,92vw)] flex-col py-3">
              {links.map(([href, label]) => (
                <a key={href} href={href} onClick={() => setOpen(false)} className={`py-2.5 text-[15px] font-medium ${INK}`}>{label}</a>
              ))}
              <div className="mt-2 flex gap-2 pb-2">
                <Link href="/login" className={`${BTN_GHOST} flex-1`}>{t.nav.login}</Link>
                <Link href="/register" className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-[#3a4efb] text-[14px] font-semibold text-white">{t.nav.register}</Link>
              </div>
            </nav>
          </div>
        )}
      </header>
    </>
  );
}

function Marquee({ t }: { t: LandingDict }) {
  const row = [...t.marquee, ...t.marquee];
  return (
    <div aria-hidden="true" className="lp-marquee-wrap overflow-hidden border-b border-[#e6e8f2] bg-white py-5 dark:border-white/[0.06] dark:bg-[#0a1342]">
      <div className="lp-marquee">
        {row.map((word, i) => (
          <span key={i} className={`flex items-center gap-6 pr-6 text-[clamp(1.1rem,2vw,1.5rem)] font-semibold tracking-tight whitespace-nowrap ${i % 2 ? "text-[#14183a]/35 dark:text-white/30" : INK}`}>
            {word}
            <svg viewBox="0 0 24 24" className="size-4 fill-[#3a4efb] dark:fill-[#62e4d4]"><path d="M12 0c.6 6.4 5.6 11.4 12 12-6.4.6-11.4 5.6-12 12-.6-6.4-5.6-11.4-12-12C6.4 11.4 11.4 6.4 12 0Z" /></svg>
          </span>
        ))}
      </div>
    </div>
  );
}

function Hero({ t }: { t: LandingDict }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [pokes, setPokes] = useState(0);

  // Aksa meloncat dan menyapa saat diklik.
  const poke = (event: React.MouseEvent<HTMLButtonElement>) => {
    setPokes((n) => n + 1);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    event.currentTarget.animate([{ transform: "none" }, { transform: "translateY(-34px) rotate(-4deg)" }, { transform: "translateY(0) scale(1.03, 0.96)" }, { transform: "none" }], { duration: 600, easing: "ease-out" });
  };


  // Aksa sedikit miring mengikuti mouse (hanya transform, murah).
  const onMove = (event: React.MouseEvent) => {
    const stage = stageRef.current;
    if (!stage || !window.matchMedia("(pointer: fine)").matches) return;
    const r = stage.getBoundingClientRect();
    const x = (event.clientX - r.left) / r.width - 0.5;
    const y = (event.clientY - r.top) / r.height - 0.5;
    stage.style.transform = `perspective(900px) rotateY(${x * 8}deg) rotateX(${-y * 6}deg)`;
  };

  return (
    <section id="top" onMouseMove={onMove} className="relative flex min-h-[calc(100svh-76px)] items-center overflow-hidden">
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(1100px_560px_at_90%_0%,#e4edfd_0,transparent_60%),radial-gradient(800px_520px_at_0%_100%,#e6f8f3_0,transparent_55%)] dark:bg-[radial-gradient(ellipse_at_70%_38%,rgba(12,175,219,0.22),transparent_35%),radial-gradient(ellipse_at_17%_40%,rgba(28,64,230,0.32),transparent_45%),linear-gradient(115deg,#080d2c_0%,#10195c_54%,#0b1240_100%)]" />
      <div aria-hidden="true" className="lp-dots lp-fade-mask absolute inset-0 -z-10 opacity-70" />
      <div aria-hidden="true" className="lp-drift absolute top-[10%] right-[-8%] -z-10 h-[520px] w-[620px] rounded-full bg-[radial-gradient(closest-side,rgba(51,164,250,0.18),transparent)] dark:bg-[radial-gradient(closest-side,rgba(36,225,161,0.16),transparent)]" />

      <div className="mx-auto grid w-[min(1180px,90vw)] items-center gap-6 py-10 lg:grid-cols-[1.08fr_0.92fr]">
        <div className="flex flex-col items-start">
          <span className="lp-fade inline-flex h-8 items-center gap-2 rounded-full border border-[#dfe4ef] bg-white/70 px-3.5 text-[12.5px] font-medium text-[#14183a] dark:border-white/15 dark:bg-white/[0.06] dark:text-white/90" style={{ "--d": "0.1s" } as React.CSSProperties}>
            <span className="lp-ping relative size-2 rounded-full bg-[#18b8a0] text-[#18b8a0] dark:bg-[#62e4d4] dark:text-[#62e4d4]" />
            {t.hero.badge}
          </span>

          <h1 className={`relative mt-6 text-[clamp(2.3rem,4.6vw,3.9rem)] leading-[1.08] font-bold tracking-[-0.045em] ${INK}`}>
            <span className="lp-line"><span>{t.hero.line1}</span></span>
            <span className="lp-line"><span>{t.hero.line2}</span></span>
            <span className="lp-line">
              <span className="relative">
                <span className="bg-gradient-to-r from-[#3a4efb] via-[#2f8df5] to-[#18b8a0] bg-clip-text text-transparent dark:from-[#62e4d4] dark:via-[#44c6ed] dark:to-[#4288ff]">{t.hero.accent}</span>
                <svg aria-hidden="true" viewBox="0 0 300 14" preserveAspectRatio="none" className="lp-draw absolute -bottom-1 left-0 h-3 w-[92%] overflow-visible fill-none stroke-[#18b8a0] dark:stroke-[#e3ff3b]" strokeWidth="3" strokeLinecap="round">
                  <path d="M2 9 C60 3 150 2 298 8" />
                </svg>
              </span>
            </span>
          </h1>

          <p className={`lp-fade mt-6 max-w-[480px] text-[15px] leading-[1.75] ${MUTED}`} style={{ "--d": "0.7s" } as React.CSSProperties}>{t.hero.sub}</p>

          <div className="lp-fade mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row" style={{ "--d": "0.85s" } as React.CSSProperties}>
            <Link href="/register" className={`group ${BTN_PRIMARY}`}>
              {t.hero.ctaPrimary}
              <span className="transition-transform duration-300 group-hover:translate-x-1"><Icon name="arrowRight" size={16} /></span>
            </Link>
            <a href="#tentang" className={BTN_GHOST}>{t.hero.ctaSecondary}</a>
          </div>

          <div className="lp-fade mt-9 flex flex-wrap items-center gap-2" style={{ "--d": "1s" } as React.CSSProperties}>
            <span className={`mr-1 text-[12px] font-medium ${MUTED}`}>{t.visual.levelsFor}</span>
            {t.levels.items.map((level) => (
              <span key={level.tag} className={`rounded-full border border-[#dfe4ef] bg-white/80 px-3 py-1 text-[12px] font-semibold dark:border-white/15 dark:bg-white/[0.05] ${INK}`}>{level.tag}</span>
            ))}
          </div>
        </div>

        <div className="lp-phone-in relative flex h-[min(74vh,580px)] min-h-[480px] items-center justify-center">
          <div ref={stageRef} className="relative flex h-full w-full items-center justify-center transition-transform duration-500 ease-out">
            <div aria-hidden="true" className="absolute left-1/2 top-1/2 h-[200px] w-[420px] -translate-x-1/2 -translate-y-1/2 rotate-[-18deg] rounded-[50%] border border-[#33a4fa]/50 dark:border-cyan-300/60 dark:shadow-[0_0_16px_rgba(53,205,247,0.6)]" />
            <span aria-hidden="true" className="lp-bob absolute left-[14%] top-[16%] size-2.5 rounded-full bg-[#33a4fa] dark:bg-cyan-300" />
            <span aria-hidden="true" className="lp-bob absolute right-[12%] bottom-[20%] size-2 rounded-full bg-[#18b8a0] dark:bg-[#e3ff3b]" style={{ "--fd": "-2s" } as React.CSSProperties} />
            <button type="button" onClick={poke} aria-label="Sapa Aksa" className="relative z-10 w-[min(76vw,430px)] cursor-pointer">
              <Mascot alt="Aksa, maskot resmi Aksara Champion" sizes="(min-width: 1024px) 430px, 76vw" float preload className="w-full" />
              <span aria-live="polite" className="pointer-events-none absolute top-0 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap">
                {pokes > 0 && <span className="inline-block rounded-2xl bg-white px-4 py-2 text-[13.5px] font-bold text-[#0b1240] shadow-lg">{t.hero.pokes[(pokes - 1) % t.hero.pokes.length]}</span>}
              </span>
            </button>
            <HeroFloats t={t} />
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- section ---------- */
function Stats({ t }: { t: LandingDict }) {
  return (
    <section aria-label="Angka" className="relative z-10 bg-gradient-to-r from-[#2f3fd9] via-[#3a4efb] to-[#2f3fd9] text-white">
      <dl className="mx-auto grid w-[min(1180px,90vw)] grid-cols-2 gap-y-5 py-7 md:grid-cols-4">
        {t.stats.map((stat, index) => (
          <div key={stat.label} className={`rv relative flex items-center justify-center gap-3 ${index > 0 ? "md:border-l md:border-white/20" : ""}`} style={{ "--d": `${index * 0.08}s` } as React.CSSProperties}>
            <dt className="order-2 max-w-[90px] text-[11px] leading-snug text-white/75">{stat.label}</dt>
            <dd className="order-1 text-[40px] leading-none font-light tracking-[-0.03em]"><CountUp value={stat.value} suffix={stat.suffix} /></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function SectionHead({ kicker, title, sub, center = false }: { kicker: string; title: string; sub?: string; center?: boolean }) {
  return (
    <div className={`rv rv-left flex flex-col gap-3 ${center ? "items-center text-center" : ""}`}>
      <span className={KICKER}>{kicker}</span>
      <h2 className={`relative inline-block ${H2}`}>
        {title}
      </h2>
      {sub && <p className={`max-w-[520px] text-[15px] leading-relaxed ${MUTED}`}>{sub}</p>}
    </div>
  );
}

function About({ t }: { t: LandingDict }) {
  return (
    <section id="tentang" className="mx-auto grid w-[min(1180px,90vw)] gap-10 py-24 lg:grid-cols-[1fr_1.1fr] lg:items-center">
      <div className="flex flex-col gap-5">
        <SectionHead kicker={t.about.kicker} title={t.about.title} />
        <p className={`rv text-[16px] leading-[1.8] ${MUTED}`} style={{ "--d": "0.1s" } as React.CSSProperties}>{t.about.body}</p>
        <div className="mt-2 flex flex-col gap-6">
          <p className={`rv self-center rounded-2xl px-4 py-2 text-center text-[13.5px] font-semibold ${INK} ${CARD}`}>{t.about.aksa}</p>
          <AksaEmote mood="bingung" sizes="240px" className="mx-auto w-[150px] sm:w-[240px]" />
        </div>
      </div>
      <div className="relative overflow-hidden rounded-[32px] border border-[#e6e8f2] bg-gradient-to-br from-[#eef0ff] via-white to-[#e6f8f3] p-5 sm:p-8 dark:border-white/[0.08] dark:from-[#141c55] dark:via-[#0d1546] dark:to-[#0b2a3a]">
      <div aria-hidden="true" className="lp-dots absolute inset-0 opacity-60" />
      <span aria-hidden="true" className="lp-drift absolute -top-20 -right-20 size-64 rounded-full bg-[radial-gradient(closest-side,rgba(58,78,251,0.22),transparent)]" />
      <div className={`${FLOAT} right-5 top-5 hidden rounded-full py-2 pl-2 sm:flex`} style={{ "--fd": "-1s" } as React.CSSProperties}>
        <span className="flex size-7 items-center justify-center rounded-full bg-[#18b8a0] text-white"><Icon name="wifi" size={14} /></span>
        <span className="flex flex-col leading-tight"><b className={`text-[12.5px] font-semibold ${INK}`}>{t.visual.online}</b><span className={`text-[10px] ${MUTED}`}>{t.visual.onlineSub}</span></span>
      </div>
      <ul className="relative flex flex-col gap-3 sm:pt-12">
        {t.about.points.map((point, index) => (
          <li key={point.title} className={`rv rv-right flex items-start gap-4 p-5 ${CARD} ${["sm:mr-10", "sm:ml-10", "sm:mr-5"][index]}`} style={{ "--d": `${index * 0.12}s` } as React.CSSProperties}>
            <span className="lp-bob flex size-11 flex-none items-center justify-center rounded-2xl bg-[#eef0ff] text-[#3a4efb] dark:bg-white/10 dark:text-[#62e4d4]" style={{ "--fd": `${-index * 1.3}s` } as React.CSSProperties}>
              <Icon name={point.icon} size={20} />
            </span>
            <span className="flex flex-col gap-1">
              <span className={`text-[15px] font-semibold ${INK}`}>{point.title}</span>
              <span className={`text-[14px] leading-relaxed ${MUTED}`}>{point.text}</span>
            </span>
          </li>
        ))}
      </ul>
      </div>
    </section>
  );
}

function ExamMini({ t }: { t: LandingDict }) {
  return (
    <div className="mt-auto rounded-2xl border border-[#e6e8f2] bg-[#f6f8fc] p-4 dark:border-white/10 dark:bg-white/[0.04]">
      <div className="flex items-center justify-between text-[11.5px] font-semibold">
        <span className={MUTED}>{t.visual.question}</span>
        <span className="flex items-center gap-1.5 rounded-full bg-[#14183a] px-2.5 py-1 text-white dark:bg-white dark:text-[#101949]"><Icon name="clock" size={12} /> <Countdown /></span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#dfe4ef] dark:bg-white/10"><div className="lp-bar h-full w-[40%] rounded-full bg-gradient-to-r from-[#3a4efb] to-[#33a4fa]" /></div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {["A", "B", "C", "D"].map((opt) => (
          <span key={opt} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[12px] font-semibold ${opt === "C" ? "border-[#3a4efb] bg-[#eef0ff] text-[#3a4efb] dark:border-[#62e4d4] dark:bg-[#62e4d4]/10 dark:text-[#62e4d4]" : `border-[#e6e8f2] bg-white dark:border-white/10 dark:bg-transparent ${INK}`}`}>
            <span className="flex size-5 items-center justify-center rounded-md bg-current/10 text-[11px]">{opt}</span>
            <span className="h-1.5 flex-1 rounded-full bg-current opacity-20" />
          </span>
        ))}
      </div>
    </div>
  );
}

function LeaderboardMini({ t }: { t: LandingDict }) {
  const rows = [
    { name: "Alya", pts: 2480, w: "92%" },
    { name: "Bima", pts: 2310, w: "84%" },
    { name: t.visual.you, pts: 2195, w: "78%", me: true },
    { name: "Citra", pts: 2050, w: "70%" },
    { name: "Dafa", pts: 1920, w: "64%" },
  ];
  return (
    <ol className="mt-auto flex flex-col gap-2">
      {rows.map((row, i) => (
        <li key={row.name} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${row.me ? "bg-[#3a4efb] text-white" : "bg-[#f6f8fc] dark:bg-white/[0.04]"}`}>
          <span className={`flex size-6 flex-none items-center justify-center rounded-full text-[11px] font-bold ${i < 3 && !row.me ? "bg-[#e3ff3b] text-[#252943]" : row.me ? "bg-white/20" : "bg-[#dfe4ef] dark:bg-white/10"} ${row.me ? "" : INK}`}>{i + 1}</span>
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className={`text-[12.5px] font-semibold ${row.me ? "" : INK}`}>{row.name}</span>
            <span className={`h-1 overflow-hidden rounded-full ${row.me ? "bg-white/25" : "bg-[#dfe4ef] dark:bg-white/10"}`}><span className={`lp-bar block h-full rounded-full ${row.me ? "bg-white" : "bg-[#3a4efb] dark:bg-[#62e4d4]"}`} style={{ width: row.w }} /></span>
          </span>
          <span className={`tabular text-[12px] font-semibold ${row.me ? "" : MUTED}`}>{row.pts.toLocaleString("id-ID")}</span>
        </li>
      ))}
    </ol>
  );
}

function CertificateMini({ t, className = "" }: { t: LandingDict; className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl border-[6px] border-[#eef0ff] bg-white p-4 text-center shadow-[0_18px_40px_-22px_rgba(20,24,58,0.5)] dark:border-[#1f2662] ${className}`}>
      <div aria-hidden="true" className="absolute inset-1.5 rounded-lg border border-dashed border-[#c9cfdd]" />
      <div className="relative flex flex-col items-center gap-1">
        <span className="flex size-8 items-center justify-center rounded-full bg-[#e3ff3b] text-[#252943]"><Icon name="medal" size={16} /></span>
        <span className="text-[9px] font-bold tracking-[0.18em] text-[#3a4efb] uppercase">{t.visual.certTitle}</span>
        <span className="font-serif text-[17px] font-semibold text-[#14183a] italic">Nadia Putri</span>
        <span className="h-px w-24 bg-[#dfe4ef]" />
        <span className="text-[9.5px] text-[#5b6075]">{t.visual.certEvent}</span>
      </div>
    </div>
  );
}

/** Ringkasan dua jalur pendaftaran (menggantikan kartu VIP yang tidak dipakai). */
function TrackMini() {
  const rows = [
    { name: "Gratis", price: "Rp0", note: "5 mapel · selesaikan 5 syarat", tone: "bg-[#eef0ff] text-[#3a4efb] dark:bg-white/10 dark:text-[#62e4d4]" },
    { name: "VIP", price: "Rp35.000", note: "5 mapel · tanpa syarat", tone: "bg-[#e3ff3b] text-[#252943]" },
  ];
  return (
    <div aria-hidden="true" className="flex flex-col gap-2.5">
      {rows.map((row) => (
        <div key={row.name} className="flex items-center justify-between gap-3 rounded-2xl border border-[#e6e8f2] bg-white p-3.5 dark:border-white/10 dark:bg-white/[0.04]">
          <span className="flex items-center gap-3">
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${row.tone}`}>{row.name}</span>
            <span className={`text-[12.5px] ${MUTED}`}>{row.note}</span>
          </span>
          <b className={`text-[14px] font-semibold ${INK}`}>{row.price}</b>
        </div>
      ))}
      <span className={`px-1 text-[11.5px] ${MUTED}`}>Mapel tambahan +Rp10.000/mapel</span>
    </div>
  );
}

function ChatMini({ t }: { t: LandingDict }) {
  return (
    <div className="mt-auto flex flex-col gap-2 text-[12px]">
      <span className="self-end rounded-2xl rounded-br-md bg-[#3a4efb] px-3 py-2 text-white">{t.visual.chatUser}</span>
      <span className={`self-start rounded-2xl rounded-bl-md bg-[#f6f8fc] px-3 py-2 dark:bg-white/[0.06] ${INK}`}>{t.visual.chatAdmin}</span>
    </div>
  );
}

function Head({ item }: { item: LandingDict["features"]["items"][number] }) {
  return (
    <>
      <span className="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#3a4efb] to-[#33a4fa] text-white transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-105">
        <Icon name={item.icon} size={20} />
      </span>
      <h3 className={`text-[16px] font-semibold tracking-tight ${INK}`}>{item.title}</h3>
      <p className={`text-[14px] leading-relaxed ${MUTED}`}>{item.text}</p>
    </>
  );
}

function Features({ t }: { t: LandingDict }) {
  const [exam, board, cert, book, vip, chat] = t.features.items;
  const cell = `rv group flex flex-col gap-3 p-6 transition duration-500 hover:-translate-y-1 ${CARD}`;
  const d = (s: number) => ({ "--d": `${s}s` }) as React.CSSProperties;

  return (
    <section id="keunggulan" className="relative border-y border-[#e6e8f2] bg-white py-24 dark:border-white/[0.06] dark:bg-[#0a1342]">
      <div aria-hidden="true" className="lp-dots lp-fade-mask absolute inset-0 opacity-50" />
      <div className="relative mx-auto w-[min(1180px,90vw)]">
        <SectionHead kicker={t.features.kicker} title={t.features.title} sub={t.features.sub} />
        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <article className={`${cell} lg:col-span-2`} style={d(0)}>
            <div className="grid gap-5 sm:grid-cols-[1fr_1.15fr] sm:items-end">
              <div className="flex flex-col gap-3"><Head item={exam} /></div>
              <ExamMini t={t} />
            </div>
          </article>
          <article className={`${cell} lg:row-span-2`} style={d(0.1)}>
            <Head item={board} />
            <span className={`mt-3 text-[11px] font-semibold tracking-wide uppercase ${MUTED}`}>{t.visual.leaderboard}</span>
            <LeaderboardMini t={t} />
          </article>
          <article className={`${cell} overflow-hidden`} style={d(0.05)}>
            <Head item={cert} />
            <CertificateMini t={t} className="mt-2 -mb-10 rotate-[-3deg] transition-transform duration-500 group-hover:rotate-0" />
          </article>
          <article className={`${cell} bg-gradient-to-br from-white to-[#f3f5ff] dark:from-white/[0.04] dark:to-white/[0.02]`} style={d(0.15)}>
            <Head item={book} />
            <div aria-hidden="true" className="relative mt-auto h-24 pt-2">
              {[2, 1, 0].map((layer) => (
                <div
                  key={layer}
                  className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 rounded-xl border border-[#e6e8f2] bg-white p-3 shadow-[0_10px_20px_-14px_rgba(20,24,58,0.4)] transition-transform duration-500 dark:border-white/10 dark:bg-[#141c55]"
                  style={{ transform: `translate(${layer * 10}px, ${-layer * 8}px) rotate(${layer * 2}deg)`, zIndex: 3 - layer, opacity: 1 - layer * 0.25 }}
                >
                  <span className="flex items-center justify-between">
                    <span className="h-2 w-24 rounded-full bg-[#3a4efb]/70 dark:bg-[#62e4d4]/70" />
                    <span className="rounded bg-[#fdecec] px-1.5 text-[9px] font-bold text-[#c62828]">PDF</span>
                  </span>
                  <span className="h-1.5 w-full rounded-full bg-[#dfe4ef] dark:bg-white/10" />
                  <span className="h-1.5 w-4/5 rounded-full bg-[#dfe4ef] dark:bg-white/10" />
                  <span className="h-1.5 w-3/5 rounded-full bg-[#dfe4ef] dark:bg-white/10" />
                </div>
              ))}
            </div>
          </article>
          <article className={`${cell} lg:col-span-2`} style={d(0)}>
            <div className="grid gap-5 sm:grid-cols-[1fr_1fr] sm:items-center">
              <div className="flex flex-col gap-3"><Head item={vip} /></div>
              <TrackMini />
            </div>
          </article>
          <article className={cell} style={d(0.1)}>
            <Head item={chat} />
            <ChatMini t={t} />
          </article>
        </div>
        <CompareTable c={t.features.compare} />
      </div>
    </section>
  );
}

/** Tabel perbandingan keuntungan jalur VIP dan Gratis. */
function CompareTable({ c }: { c: LandingDict["features"]["compare"] }) {
  const cellValue = (v: boolean | string, vip: boolean) =>
    v === true ? (
      <span className={`inline-flex size-7 items-center justify-center rounded-full ${vip ? "bg-[#e3ff3b] text-[#252943]" : "bg-[#eef0ff] text-[#3a4efb]"}`}>
        <Icon name="check" size={16} strokeWidth={2.5} />
        <span className="sr-only">Ya</span>
      </span>
    ) : v === false ? (
      <span className={`inline-flex size-7 items-center justify-center rounded-full bg-[#f6f8fc] text-[#9aa0b4] dark:bg-white/[0.06]`}>
        <Icon name="close" size={14} strokeWidth={2.5} />
        <span className="sr-only">Tidak</span>
      </span>
    ) : (
      <span className={`text-[13.5px] font-semibold ${INK}`}>{v}</span>
    );
  return (
    <div className={`rv mt-4 overflow-hidden p-0 ${CARD}`}>
      <div className="flex flex-col gap-1 px-6 pt-6">
        <h3 className={`text-[18px] font-semibold tracking-tight ${INK}`}>{c.title}</h3>
        <p className={`text-[14px] ${MUTED}`}>{c.sub}</p>
      </div>
      <div className="overflow-x-auto px-2 pb-3 sm:px-4">
        <table className="mt-4 w-full min-w-[420px] border-separate border-spacing-0 text-left">
          <thead>
            <tr>
              <th scope="col" className={`px-4 py-3 text-[12px] font-semibold tracking-wide uppercase ${MUTED}`}>{c.feature}</th>
              <th scope="col" className="w-[28%] px-4 py-3 text-center">
                <span className="rounded-full bg-[#e3ff3b] px-3 py-1 text-[12px] font-bold text-[#252943]">{c.vip}</span>
              </th>
              <th scope="col" className="w-[28%] px-4 py-3 text-center">
                <span className="rounded-full bg-[#eef0ff] px-3 py-1 text-[12px] font-bold text-[#3a4efb] dark:bg-white/10 dark:text-[#62e4d4]">{c.free}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {c.rows.map((row) => (
              <tr key={row.label}>
                <th scope="row" className={`border-t border-[#e6e8f2] px-4 py-3.5 text-[14px] font-medium dark:border-white/10 ${INK}`}>{row.label}</th>
                <td className="border-t border-[#e6e8f2] bg-[#fbffe0]/60 px-4 py-3.5 text-center dark:border-white/10 dark:bg-white/[0.03]">{cellValue(row.vip, true)}</td>
                <td className="border-t border-[#e6e8f2] px-4 py-3.5 text-center dark:border-white/10">{cellValue(row.free, false)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Levels({ t }: { t: LandingDict }) {
  const tones = ["bg-[#3a4efb] text-white", "bg-[#e3ff3b] text-[#252943]", "bg-[#252943] text-white", "bg-gradient-to-br from-[#18b8a0] to-[#33a4fa] text-white"];
  return (
    <section id="jenjang" className="mx-auto w-[min(1180px,90vw)] py-20">
      <SectionHead kicker={t.levels.kicker} title={t.levels.title} sub={t.levels.sub} />
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {t.levels.items.map((item, index) => (
          <article key={item.tag} className={`rv rv-pop group relative flex min-h-[190px] flex-col justify-between overflow-hidden rounded-[28px] p-6 transition duration-500 hover:-translate-y-1.5 ${tones[index]}`} style={{ "--d": `${index * 0.08}s` } as React.CSSProperties}>
            <span aria-hidden="true" className="absolute -right-8 -bottom-10 size-32 rounded-full bg-white/10 transition-transform duration-500 group-hover:scale-125" />
            <span className="relative self-start rounded-full bg-white/20 px-3 py-1 text-[12px] font-bold">{item.tag}</span>
            <span className="relative flex flex-col gap-1">
              <span className="text-[18px] leading-tight font-semibold tracking-tight">{item.title}</span>
              <span className="text-[13px] leading-snug opacity-85">{item.text}</span>
            </span>
          </article>
        ))}
      </div>
    </section>
  );
}

function Steps({ t }: { t: LandingDict }) {
  return (
    <section id="cara-ikut" className="mx-auto grid w-[min(1180px,90vw)] gap-12 py-20 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
      <div className="flex flex-col gap-6 lg:sticky lg:top-28">
        <SectionHead kicker={t.steps.kicker} title={t.steps.title} sub={t.steps.sub} />
        <Link href="/register" className={`rv self-start ${BTN_PRIMARY}`}>{t.steps.cta} <Icon name="arrowRight" size={16} /></Link>
        <div className="rv flex items-end gap-2">
          <Mascot sizes="150px" float className="w-[96px] flex-none sm:w-[150px]" />
          <p className={`mb-16 rounded-2xl rounded-bl-none px-4 py-2 text-[13.5px] font-semibold ${INK} ${CARD}`}>{t.steps.aksa}</p>
        </div>
      </div>
      <ol className="relative flex flex-col gap-4 before:absolute before:top-6 before:bottom-6 before:left-[27px] before:w-px before:bg-[#dfe4ef] dark:before:bg-white/10">
        {t.steps.items.map((step, index) => (
          <li key={step.title} className={`rv rv-right relative flex items-start gap-5 p-5 ${CARD}`} style={{ "--d": `${index * 0.1}s` } as React.CSSProperties}>
            <span className="relative z-10 flex size-9 flex-none items-center justify-center rounded-full bg-[#14183a] text-[14px] font-bold text-white dark:bg-white dark:text-[#101949]">{index + 1}</span>
            <span className="flex flex-1 flex-col gap-1 pt-1">
              <span className={`text-[16px] font-semibold ${INK}`}>{step.title}</span>
              <span className={`text-[14px] leading-relaxed ${MUTED}`}>{step.text}</span>
            </span>
            <span className="hidden size-11 flex-none items-center justify-center rounded-2xl bg-[#eef0ff] text-[#3a4efb] sm:flex dark:bg-white/10 dark:text-[#62e4d4]">
              <Icon name={(["user", "layers", "clipboard", "medal"] as const)[index]} size={20} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Testimonials({ t }: { t: LandingDict }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const items = t.testimonials.items;

  const go = (next: number) => {
    const track = trackRef.current;
    const card = track?.firstElementChild as HTMLElement | null;
    if (!track || !card) return;
    const step = card.offsetWidth + 20;
    const visible = Math.max(1, Math.round(track.parentElement!.clientWidth / step));
    const max = Math.max(0, items.length - visible);
    const target = next > max ? 0 : next < 0 ? max : next;
    setIndex(target);
    track.style.transform = `translateX(${-target * step}px)`;
  };

  useEffect(() => {
    const onResize = () => go(index);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });

  return (
    <section id="testimoni" className="mx-auto w-[min(1180px,90vw)] py-20">
      <div className="flex items-end justify-between gap-6">
        <SectionHead kicker={t.testimonials.kicker} title={t.testimonials.title} />
        <div className="rv flex flex-none gap-2">
          <button type="button" onClick={() => go(index - 1)} aria-label={t.testimonials.prev} className={`flex size-11 items-center justify-center rounded-full border border-[#dfe4ef] transition hover:-translate-x-0.5 dark:border-white/15 ${INK}`}><Icon name="chevronLeft" size={18} /></button>
          <button type="button" onClick={() => go(index + 1)} aria-label={t.testimonials.next} className={`flex size-11 items-center justify-center rounded-full border border-[#dfe4ef] transition hover:translate-x-0.5 dark:border-white/15 ${INK}`}><Icon name="chevronRight" size={18} /></button>
        </div>
      </div>
      <div className="mt-12 overflow-hidden">
        <div ref={trackRef} className="flex gap-5 transition-transform duration-700 ease-[cubic-bezier(0.22,0.9,0.28,1)]">
          {items.map((item, i) => (
            <figure key={item.name} className={`rv flex w-[min(80vw,340px)] flex-none flex-col justify-between gap-6 p-6 ${CARD}`} style={{ "--d": `${Math.min(i, 3) * 0.1}s` } as React.CSSProperties}>
              <blockquote className="flex flex-col gap-3">
                <span aria-hidden="true" className="h-6 font-serif text-[48px] leading-[0.8] font-bold text-[#3a4efb] dark:text-[#e3ff3b]">“</span>
                <p className={`text-[15px] leading-[1.7] ${INK} opacity-85`}>{item.quote}</p>
              </blockquote>
              <figcaption className="flex items-center gap-3">
                <span className="flex size-10 flex-none items-center justify-center rounded-full bg-gradient-to-br from-[#3a4efb] to-[#33a4fa] text-[13px] font-semibold text-white">
                  {item.name.split(" ").map((part) => part[0]).join("").slice(0, 2)}
                </span>
                <span className="flex flex-col">
                  <span className={`text-[14px] font-semibold ${INK}`}>{item.name}</span>
                  <span className={`text-[12.5px] ${MUTED}`}>{item.role}</span>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

function Faq({ t, waHref }: { t: LandingDict; waHref: string | null }) {
  return (
    <section id="faq" className="group/faq mx-auto grid w-[min(1180px,90vw)] gap-12 py-24 lg:grid-cols-2">
      {/* Di HP Aksa tampil setelah daftar pertanyaan supaya susunan asli tidak bergeser. */}
      <div className="contents lg:flex lg:flex-col lg:gap-6">
        <SectionHead kicker={t.faq.kicker} title={t.faq.title} sub={t.faq.sub} />
        <div className={`rv relative flex w-full max-w-[420px] flex-col gap-4 overflow-hidden p-5 ${CARD}`}>
          <div aria-hidden="true" className="lp-dots absolute inset-0 opacity-40" />
          <div className="relative flex items-center gap-3">
            <span className="relative flex size-10 items-center justify-center">
              <ThemeLogo framed className="size-10" />
              <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-white bg-[#22c55e] dark:border-[#0d1546]" />
            </span>
            <span className="flex flex-col leading-tight">
              <b className={`text-[14px] font-semibold ${INK}`}>Admin Aksara</b>
              <span className="text-[12px] text-[#15803d] dark:text-[#4ade80]">online</span>
            </span>
          </div>
          <div className="relative"><ChatMini t={t} /></div>
          {waHref && (
            <a href={waHref} target="_blank" rel="noopener noreferrer" className={`relative self-start ${BTN_GHOST}`}>
              <Icon name="chat" size={16} /> {t.faq.contact}
            </a>
          )}
        </div>
        <div className="order-2 flex w-full max-w-[420px] flex-col gap-5 justify-self-center lg:order-none">
          <p className={`rv self-center rounded-2xl px-4 py-2 text-center text-[13.5px] font-semibold ${INK} ${CARD}`}>
            <span className="group-has-[details[open]]/faq:hidden">{t.faq.aksa}</span>
            <span className="hidden group-has-[details[open]]/faq:inline">{t.faq.aha}</span>
          </p>
          {/* Membuka satu pertanyaan mengubah Aksa yang bertanya-tanya menjadi "aha". */}
          <AksaEmote mood="tanya" sizes="220px" className="mx-auto w-[150px] group-has-[details[open]]/faq:hidden sm:w-[220px]" />
          <div className="relative mx-auto hidden w-[180px] group-has-[details[open]]/faq:block sm:w-[200px]">
            <Mascot pose="tunjuk" sizes="200px" className="aksa-hidup w-full" />
          </div>
        </div>
      </div>
      <div className="order-1 flex flex-col lg:order-none">
        {t.faq.items.map((item, index) => (
          <details key={item.q} name="landing-faq" className="rv rv-right group border-b border-[#dfe4ef] dark:border-white/10" style={{ "--d": `${index * 0.08}s` } as React.CSSProperties}>
            <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-[15px] font-semibold ${INK} [&::-webkit-details-marker]:hidden`}>
              {item.q}
              <span className="flex size-8 flex-none items-center justify-center rounded-full bg-[#eef0ff] text-[#3a4efb] transition-transform duration-300 group-open:rotate-45 dark:bg-white/10 dark:text-[#62e4d4]">
                <Icon name="plus" size={16} />
              </span>
            </summary>
            <p className={`pb-5 text-[14px] leading-relaxed ${MUTED}`}>{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function FinalCta({ t }: { t: LandingDict }) {
  return (
    <section className="mx-auto w-[min(1180px,90vw)] pb-24">
      <div className="rv rv-pop relative grid overflow-hidden rounded-[32px] bg-[#252943] px-6 py-14 text-white sm:px-12 lg:grid-cols-[1.2fr_0.8fr] lg:items-center lg:py-16 dark:bg-[#3a4efb]">
        <span aria-hidden="true" className="lp-drift absolute -top-24 -right-24 size-80 rounded-full bg-[radial-gradient(closest-side,rgba(98,228,212,0.35),transparent)]" />
        <span aria-hidden="true" className="absolute -bottom-28 -left-16 size-72 rounded-full bg-[radial-gradient(closest-side,rgba(58,78,251,0.45),transparent)] dark:bg-[radial-gradient(closest-side,rgba(227,255,59,0.25),transparent)]" />
        <span aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] bg-[size:18px_18px] [mask-image:linear-gradient(90deg,transparent,black)]" />
        <div className="relative text-center lg:text-left">
        <h2 className="relative text-[clamp(1.8rem,3.6vw,2.8rem)] leading-tight font-bold tracking-[-0.035em]">{t.cta.title}</h2>
        <p className="relative mx-auto mt-3 max-w-[460px] text-[15px] text-white/75 lg:mx-0">{t.cta.sub}</p>
        <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
          <Link href="/register" className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#e3ff3b] px-6 text-[14px] font-semibold text-[#252943] transition hover:-translate-y-0.5">{t.cta.primary} <Icon name="arrowRight" size={16} /></Link>
          <Link href="/login" className="inline-flex h-11 items-center justify-center rounded-full border border-white/30 px-6 text-[14px] font-semibold transition hover:-translate-y-0.5 hover:bg-white/10">{t.cta.secondary}</Link>
        </div>
        </div>
        <div aria-hidden="true" className="relative mx-auto mt-12 hidden w-full max-w-[320px] sm:block lg:mt-0">
          <CertificateMini t={t} className="lp-bob rotate-[4deg]" />
          <div className="lp-bob absolute -bottom-5 -left-6 flex items-center gap-2 rounded-2xl bg-[#e3ff3b] p-2.5 pr-3.5 text-[#252943] shadow-xl" style={{ "--fd": "-2s" } as React.CSSProperties}>
            <Icon name="medal" size={18} /><b className="text-[13px] font-semibold">{t.visual.rankValue}</b>
          </div>
          <div className="lp-bob absolute -top-5 -right-3 flex size-12 items-center justify-center rounded-2xl bg-white text-[#3a4efb] shadow-xl" style={{ "--fd": "-3.5s" } as React.CSSProperties}>
            <Icon name="star" size={22} />
          </div>
        </div>
      </div>
    </section>
  );
}

function Footer({ t, waHref }: { t: LandingDict; waHref: string | null }) {
  const link = "inline-block text-white/70 transition hover:translate-x-1 hover:text-white";
  return (
    <footer className="relative overflow-hidden bg-gradient-to-b from-[#2f3fd9] to-[#2433b8] pt-16 pb-7 text-white dark:from-[#0b1240] dark:to-[#060b2a]">
      <div className="mx-auto grid w-[min(1180px,90vw)] gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="flex flex-col gap-4">
          <span className="flex items-center gap-2.5">
            <ThemeLogo framed className="size-9" />
            <span className="text-[17px] font-semibold tracking-tight">Aksara Champion</span>
          </span>
          <p className="max-w-[260px] text-[13px] leading-relaxed text-white/70">{t.footer.blurb}</p>
        </div>
        <div>
          <h3 className="mb-4 text-[13px] font-semibold">{t.footer.explore}</h3>
          <ul className="grid gap-2.5 text-[13px]">
            <li><a className={link} href="#tentang">{t.nav.about}</a></li>
            <li><a className={link} href="#keunggulan">{t.nav.features}</a></li>
            <li><a className={link} href="#jenjang">{t.nav.levels}</a></li>
            <li><a className={link} href="#cara-ikut">{t.nav.steps}</a></li>
          </ul>
        </div>
        <div>
          <h3 className="mb-4 text-[13px] font-semibold">{t.footer.account}</h3>
          <ul className="grid gap-2.5 text-[13px]">
            <li><Link className={link} href="/login">{t.nav.login}</Link></li>
            <li><Link className={link} href="/register">{t.nav.register}</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="mb-4 text-[13px] font-semibold">{t.footer.help}</h3>
          <ul className="grid gap-2.5 text-[13px]">
            <li><a className={link} href="#faq">{t.nav.faq}</a></li>
            {waHref && <li><a className={link} href={waHref} target="_blank" rel="noopener noreferrer">{t.footer.contactAdmin}</a></li>}
            <li><Link className={link} href="/pemenang">{t.footer.winners}</Link></li>
            <li><Link className={link} href="/verifikasi-sertifikat">{t.footer.verify}</Link></li>
            <li><Link className={link} href={LEGAL_PATHS.terms}>{t.footer.terms}</Link></li>
            <li><Link className={link} href={LEGAL_PATHS.privacy}>{t.footer.privacy}</Link></li>
          </ul>
        </div>
      </div>
      <p className="mx-auto mt-14 w-[min(1180px,90vw)] border-t border-white/15 pt-6 text-center text-[12px] text-white/60">
        © {new Date().getFullYear()} Aksara Champion. {t.footer.rights}
      </p>
    </footer>
  );
}

export function LandingPage() {
  const rootRef = useRef<HTMLElement>(null);
  const [lang, setLang] = useLang();
  const t = dictionaries[lang];
  const waHref = getAdminWhatsAppHref();
  useReveal(rootRef);

  return (
    <SmoothScroll>
      <GlowCursorLayer />
      <main ref={rootRef} className="lp relative min-h-screen overflow-x-clip bg-[#f6f8fc] text-[#14183a] selection:bg-[#3a4efb]/20 dark:bg-[#080f36] dark:text-white">
        <Navbar t={t} lang={lang} setLang={setLang} />
        <Hero t={t} />
        <Stats t={t} />
        <Marquee t={t} />
        <About t={t} />
        <Features t={t} />
        <Levels t={t} />
        <Steps t={t} />
        <Testimonials t={t} />
        <Faq t={t} waHref={waHref} />
        <FinalCta t={t} />
        <Footer t={t} waHref={waHref} />
      </main>
    </SmoothScroll>
  );
}
