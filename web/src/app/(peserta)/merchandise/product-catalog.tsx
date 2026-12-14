import { Icon } from "@/components/ui/icon";
import type { MerchView } from "@/server/modules/merchandise/view";

/** Grid produk aktif dari katalog panitia. Tombol "Beli" mencatat klik lalu membuka Orderonline.id. */
export function ProductCatalog({ products }: { products: MerchView[] }) {
  return (
    <section
      aria-label="Katalog merchandise"
      className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-4 sm:gap-5"
    >
      {products.map((p) => (
        <article
          key={p.id}
          className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-3.5"
        >
          <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl bg-canvas text-ink-muted">
            {p.imageUrl ? (
              // Foto dari Blob privat lewat route API; next/image tidak dipakai agar cookie sesi ikut terkirim.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.imageUrl} alt={p.name} loading="lazy" className="absolute inset-0 size-full object-cover" />
            ) : (
              <Icon name="image" size={36} strokeWidth={1.6} />
            )}
          </div>
          <div className="flex flex-col gap-0.5 px-1">
            <h3 className="text-[15px] font-bold">{p.name}</h3>
            {p.description && <p className="line-clamp-3 text-[13px] text-ink-muted">{p.description}</p>}
          </div>
          <div className="mt-auto flex items-center justify-between gap-2 px-1 pb-1">
            <span className="tabular text-[15px] font-semibold">{p.priceLabel}</span>
            <a
              href={p.buyHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Beli ${p.name} di Orderonline.id (tab baru)`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-blue px-3.5 text-[13px] font-bold text-white transition hover:bg-brand-blue-deep"
            >
              Beli <Icon name="arrowUpRight" size={16} />
            </a>
          </div>
        </article>
      ))}
    </section>
  );
}
