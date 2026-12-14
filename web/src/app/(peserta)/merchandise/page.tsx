import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Icon } from "@/components/ui/icon";
import { IconTile } from "@/components/ui/primitives";
import { requireParticipant } from "@/server/auth/session";
import { listActiveProducts } from "@/server/modules/merchandise/service";
import { toMerchView } from "@/server/modules/merchandise/view";
import { ProductCatalog } from "./product-catalog";

export const metadata: Metadata = { title: "Merchandise" };

export default async function MerchandisePage() {
  await requireParticipant();
  const products = (await listActiveProducts()).map(toMerchView);

  return (
    <>
      <PageHeader
        title="Merchandise"
        subtitle="Pembelian dan pembayaran dilakukan di Orderonline.id, bukan di platform ini."
      />

      <section className="relative flex flex-wrap items-center justify-between gap-5 overflow-hidden rounded-3xl bg-brand-navy p-6 text-white sm:p-7">
        <span
          aria-hidden="true"
          className="bg-brand-gradient absolute -right-8 -bottom-20 size-60 rounded-full opacity-55"
        />
        <div className="relative flex max-w-[520px] flex-col gap-2">
          <h2 className="text-xl leading-snug font-semibold sm:text-2xl">
            Rayakan prestasimu dengan merchandise Aksara Champion
          </h2>
          <p className="text-sm text-brand-mist">
            Pilih produk, lalu selesaikan pemesanan di Orderonline.id.
          </p>
        </div>
      </section>

      {products.length === 0 ? (
        <section className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-blue-soft text-brand-blue">
            <Icon name="image" size={26} />
          </span>
          <h2 className="text-lg font-bold">Belum ada merchandise</h2>
          <p className="max-w-sm text-sm leading-relaxed text-ink-muted">
            Katalog merchandise akan tampil di sini setelah dibuka oleh panitia.
          </p>
        </section>
      ) : (
        <ProductCatalog products={products} />
      )}

      <section className="flex flex-wrap items-center gap-3 rounded-[20px] border border-line bg-surface px-5 py-[18px]">
        <IconTile className="size-10">
          <Icon name="info" />
        </IconTile>
        <p className="flex-[1_1_260px] text-[13px] leading-relaxed text-ink-muted">
          Tombol &quot;Beli&quot; membuka halaman produk di Orderonline.id pada tab
          baru. Status pesanan, pengiriman, dan pengembalian diurus oleh
          Orderonline.id. Pertanyaan lain: hubungi panitia via WhatsApp.
        </p>
      </section>
    </>
  );
}
