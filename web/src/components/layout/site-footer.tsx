import Link from "next/link";
import { getAdminWhatsAppHref } from "@/lib/admin-whatsapp";
import { ThemeLogo } from "@/components/brand/theme-logo";
import { LEGAL_PATHS } from "@/lib/legal";

/** Footer area peserta. */
export function SiteFooter() {
  const helpUrl = getAdminWhatsAppHref();
  return (
    <footer className="mt-10 flex flex-col gap-4 rounded-[28px] bg-surface px-5 py-4 sm:px-6 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2.5">
        <ThemeLogo framed className="size-8" />
        <span>
          © 2026 <b className="text-ink">Aksara Champion</b> · Platform olimpiade online
        </span>
      </div>
      <nav aria-label="Tautan footer" className="flex flex-wrap gap-x-5 gap-y-1">
        <Link href="/event" className="inline-flex min-h-11 items-center font-semibold hover:text-ink">
          Pilih Event
        </Link>
        <Link href="/kompetisi#panduan" className="inline-flex min-h-11 items-center font-semibold hover:text-ink">
          Aturan ujian
        </Link>
        <Link href="/pemenang" className="inline-flex min-h-11 items-center font-semibold hover:text-ink">
          Pemenang Resmi
        </Link>
        <Link href={LEGAL_PATHS.terms} className="inline-flex min-h-11 items-center font-semibold hover:text-ink">
          Syarat &amp; Ketentuan
        </Link>
        <Link href={LEGAL_PATHS.privacy} className="inline-flex min-h-11 items-center font-semibold hover:text-ink">
          Kebijakan Privasi
        </Link>
        {helpUrl ? (
          <a href={helpUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold hover:text-ink">
            Bantuan WhatsApp
          </a>
        ) : (
          <span className="inline-flex min-h-11 items-center text-ink-muted" title="Nomor WhatsApp admin belum dikonfigurasi">
            Bantuan WhatsApp belum tersedia
          </span>
        )}
      </nav>
    </footer>
  );
}
