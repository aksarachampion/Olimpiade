import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";

/**
 * Pengganti halaman admin yang tampilannya masih memakai data contoh.
 * Lebih jujur daripada menampilkan angka/tabel palsu seolah-olah data asli.
 */
export function NotConnected({ title, subtitle, what, related }: { title: string; subtitle?: string; what: string; related?: { href: string; label: string }[] }) {
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} showBack={false} />
      <section className="flex flex-col items-center gap-3 rounded-[28px] border border-dashed border-line bg-surface px-6 py-14 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-warning-soft text-warning">
          <Icon name="info" size={24} />
        </span>
        <h2 className="text-lg font-semibold tracking-tight">Belum terhubung ke database</h2>
        <p className="max-w-lg text-sm leading-relaxed text-ink-muted">
          {what} Tampilan sebelumnya hanya berisi data contoh, jadi disembunyikan agar tidak disangka data asli.
        </p>
        {related && related.length > 0 && (
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {related.map((r) => (
              <Link
                key={r.href}
                href={r.href}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-canvas"
              >
                {r.label} <Icon name="arrowRight" size={16} />
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
