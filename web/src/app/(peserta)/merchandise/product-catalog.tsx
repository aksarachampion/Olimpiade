"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/components/ui/primitives";
import type { MerchView } from "@/server/modules/merchandise/view";

/**
 * Grid produk aktif dari katalog panitia (sampul rasio 1:1).
 * Klik produk membuka pop-up berisi foto & deskripsi lengkap; tombol "Beli" di pop-up
 * mencatat klik lalu membuka tautan pembelian yang diisi admin.
 */
export function ProductCatalog({ products }: { products: MerchView[] }) {
  const [selected, setSelected] = useState<MerchView | null>(null);
  return (
    <>
      <section
        aria-label="Katalog merchandise"
        className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-4 sm:gap-5"
      >
        {products.map((p) => (
          <article key={p.id} className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-3.5">
            <button
              type="button"
              onClick={() => setSelected(p)}
              aria-label={`Lihat detail ${p.name}`}
              className="group relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-canvas text-ink-muted"
            >
              {p.imageUrl ? (
                // Foto dari Blob privat lewat route API; next/image tidak dipakai agar cookie sesi ikut terkirim.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.imageUrl} alt={p.name} loading="lazy" className="absolute inset-0 size-full object-cover transition group-hover:scale-[1.03]" />
              ) : (
                <Icon name="image" size={36} strokeWidth={1.6} />
              )}
            </button>
            <div className="flex flex-col gap-0.5 px-1">
              <h3 className="text-[15px] font-bold">{p.name}</h3>
              {p.description && <p className="line-clamp-2 text-[13px] text-ink-muted">{p.description}</p>}
            </div>
            <div className="mt-auto flex items-center justify-between gap-2 px-1 pb-1">
              <span className="tabular text-[15px] font-semibold">{p.priceLabel}</span>
              <button
                type="button"
                onClick={() => setSelected(p)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-blue px-3.5 text-[13px] font-bold text-white transition hover:bg-brand-blue-deep"
              >
                Beli <Icon name="arrowRight" size={16} />
              </button>
            </div>
          </article>
        ))}
      </section>
      <ProductDialog product={selected} onClose={() => setSelected(null)} />
    </>
  );
}

function ProductDialog({ product, onClose }: { product: MerchView | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [photo, setPhoto] = useState(0);
  const open = product !== null;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const photos = product ? (product.imageUrls.length ? product.imageUrls : product.imageUrl ? [product.imageUrl] : []) : [];
  const current = photos[Math.min(photo, photos.length - 1)];

  return (
    <dialog
      ref={ref}
      aria-labelledby="produk-judul"
      onClose={() => { setPhoto(0); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
      className="m-auto w-[min(520px,calc(100vw-32px))] overflow-hidden rounded-3xl border-0 bg-surface p-0 text-ink shadow-2xl backdrop:bg-brand-navy/55"
    >
      {product && (
        <div className="flex max-h-[calc(100dvh-48px)] flex-col overflow-y-auto">
          <div className="relative aspect-square w-full flex-none bg-canvas text-ink-muted">
            {current ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={current} alt={product.name} className="absolute inset-0 size-full object-cover" />
            ) : (
              <span className="absolute inset-0 flex items-center justify-center"><Icon name="image" size={48} strokeWidth={1.6} /></span>
            )}
            <button
              type="button"
              aria-label="Tutup"
              onClick={() => ref.current?.close()}
              className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-xl bg-surface/90 text-ink shadow hover:bg-surface"
            >
              <Icon name="close" />
            </button>
          </div>
          {photos.length > 1 && (
            <div className="flex gap-2 overflow-x-auto px-5 pt-4">
              {photos.map((src, i) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setPhoto(i)}
                  aria-label={`Foto ${i + 1}`}
                  aria-pressed={i === photo}
                  className={cx("relative size-14 flex-none overflow-hidden rounded-xl border-2", i === photo ? "border-brand-blue" : "border-transparent opacity-70 hover:opacity-100")}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-col gap-3 p-5 sm:p-6">
            <div className="flex flex-col gap-1">
              <h2 id="produk-judul" className="text-lg font-bold sm:text-xl">{product.name}</h2>
              <span className="tabular text-base font-semibold text-brand-blue-deep">{product.priceLabel}</span>
            </div>
            {product.description
              ? <p className="text-sm leading-relaxed whitespace-pre-line text-ink-muted">{product.description}</p>
              : <p className="text-sm text-ink-muted">Belum ada deskripsi produk.</p>}
            <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => ref.current?.close()}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line px-4 text-sm font-bold hover:bg-canvas"
              >
                Tutup
              </button>
              <a
                href={product.buyHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Beli ${product.name} (tab baru)`}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-brand-blue px-5 text-sm font-bold text-white transition hover:bg-brand-blue-deep"
              >
                Beli sekarang <Icon name="arrowUpRight" size={16} />
              </a>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
