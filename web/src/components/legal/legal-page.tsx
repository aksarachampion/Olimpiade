import type { ReactNode } from "react";
import Link from "next/link";
import { ThemeLogo } from "@/components/brand/theme-logo";
import { Icon, type IconName } from "@/components/ui/icon";
import { Card, IconTile, cx } from "@/components/ui/primitives";
import { getAdminWhatsAppDisplay, getAdminWhatsAppHref } from "@/lib/admin-whatsapp";
import { LEGAL_DRAFT_NOTICE, LEGAL_EFFECTIVE_DATE, LEGAL_PATHS } from "@/lib/legal";

export type LegalSection = { id: string; title: string; body: ReactNode };

/** Placeholder yang wajib diisi panitia; disorot agar mudah ditemukan saat peninjauan. */
export function Ph({ children }: { children: ReactNode }) {
  return (
    <mark className="rounded-md bg-warning-soft px-1 py-0.5 font-semibold text-warning-ink">
      {children}
    </mark>
  );
}

/** Tautan kontak panitia (WhatsApp) atau placeholder bila nomor belum dikonfigurasi. */
export function ContactLink() {
  const href = getAdminWhatsAppHref();
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-blue-deep underline underline-offset-2 hover:text-brand-blue">
      WhatsApp panitia ({getAdminWhatsAppDisplay()})
    </a>
  ) : (
    <>
      WhatsApp panitia <Ph>[Nomor WhatsApp panitia]</Ph>
    </>
  );
}

/** Daftar berpoin untuk isi dokumen legal. */
export function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2.5">
          <span aria-hidden="true" className="mt-2.5 size-1.5 flex-none rounded-full bg-brand-blue" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

const navLink = "inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-ink-muted transition hover:bg-surface hover:text-ink";

/** Tata letak halaman legal publik, mengikuti gaya /verifikasi-sertifikat. */
export function LegalPage({
  icon,
  title,
  intro,
  sections,
}: {
  icon: IconName;
  title: string;
  intro: ReactNode;
  sections: LegalSection[];
}) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Aksara Champion, beranda">
          <ThemeLogo framed className="size-10" />
          <span className="flex flex-col leading-tight">
            <span className="text-base font-semibold">Aksara</span>
            <span className="text-[13px] font-semibold text-ink-muted">Champion</span>
          </span>
        </Link>
        <nav aria-label="Navigasi halaman legal" className="flex flex-wrap items-center gap-1">
          <Link href={LEGAL_PATHS.terms} className={navLink}>Syarat &amp; Ketentuan</Link>
          <Link href={LEGAL_PATHS.privacy} className={navLink}>Kebijakan Privasi</Link>
          <Link href="/login" className={navLink}>Masuk</Link>
        </nav>
      </header>

      <main className="flex flex-1 justify-center px-4 pt-4 pb-16 sm:pt-8">
        <div className="flex w-full max-w-3xl flex-col gap-6">
          {LEGAL_DRAFT_NOTICE && (
            <div role="note" className="flex items-start gap-3 rounded-2xl border border-warning-line bg-warning-soft p-4 text-sm leading-relaxed text-warning-ink">
              <Icon name="warning" size={20} className="mt-0.5 flex-none" />
              <p>
                <b>{LEGAL_DRAFT_NOTICE}.</b> Teks bertanda <Ph>[..]</Ph> adalah placeholder yang harus
                diisi panitia, dan seluruh isi perlu diperiksa kesesuaiannya sebelum halaman ini dipakai secara resmi.
              </p>
            </div>
          )}

          <div className="flex flex-col items-center gap-3 text-center">
            <IconTile tone="navy" className="size-14 rounded-2xl">
              <Icon name={icon} size={26} />
            </IconTile>
            <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em] sm:text-[34px]">{title}</h1>
            <p className="text-sm text-ink-muted">Berlaku sejak {LEGAL_EFFECTIVE_DATE}</p>
          </div>

          <Card className="text-[15px] leading-relaxed text-ink-muted">{intro}</Card>

          <Card as="section" aria-labelledby="legal-toc">
            <h2 id="legal-toc" className="mb-3 text-base font-semibold">Daftar isi</h2>
            <ol className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {sections.map((s, i) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="inline-flex min-h-9 items-center gap-2 font-semibold text-brand-blue-deep hover:text-brand-blue hover:underline">
                    <span className="w-5 text-ink-muted tabular-nums">{i + 1}.</span>
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </Card>

          <Card as="article" className="flex flex-col gap-8">
            {sections.map((s, i) => (
              <section key={s.id} id={s.id} className="scroll-mt-6">
                <h2 className="mb-3 text-lg font-semibold tracking-tight">
                  {i + 1}. {s.title}
                </h2>
                <div className="flex flex-col gap-3 text-[15px] leading-relaxed text-ink-muted [&_b]:text-ink">
                  {s.body}
                </div>
              </section>
            ))}
          </Card>

          <LegalFooter />
        </div>
      </main>
    </div>
  );
}

function LegalFooter({ className }: { className?: string }) {
  return (
    <footer className={cx("flex flex-col gap-2 text-center text-sm text-ink-muted sm:flex-row sm:justify-between sm:text-left", className)}>
      <span>© {new Date().getFullYear()} Aksara Champion</span>
      <span className="flex flex-wrap justify-center gap-x-4">
        <Link href="/" className="font-semibold hover:text-ink">Beranda</Link>
        <Link href="/verifikasi-sertifikat" className="font-semibold hover:text-ink">Verifikasi Sertifikat</Link>
        <Link href={LEGAL_PATHS.terms} className="font-semibold hover:text-ink">Syarat &amp; Ketentuan</Link>
        <Link href={LEGAL_PATHS.privacy} className="font-semibold hover:text-ink">Kebijakan Privasi</Link>
      </span>
    </footer>
  );
}
