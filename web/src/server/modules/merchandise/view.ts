import "server-only";
import type { listActiveProducts } from "./service";

type Product = Awaited<ReturnType<typeof listActiveProducts>>[number];

export type MerchView = {
  id: string;
  name: string;
  description: string | null;
  priceLabel: string;
  imageUrl: string | null;
  /** Semua foto produk (foto pertama = sampul). */
  imageUrls: string[];
  /** Tautan internal: catat klik lalu arahkan ke Orderonline.id. */
  buyHref: string;
};

export const formatRupiah = (n: bigint) => `Rp${new Intl.NumberFormat("id-ID").format(n)}`;

export function imageKeysOf(p: { imageFileKeys: unknown }) {
  return Array.isArray(p.imageFileKeys) ? p.imageFileKeys.filter((k): k is string => typeof k === "string" && k.length > 0) : [];
}

/**
 * URL gambar produk. Kunci berkas Blob (privat) dilayani lewat route API;
 * URL https absolut atau path publik ("/...") dipakai apa adanya.
 */
export function productImageUrl(p: { id: string; imageFileKeys: unknown }, index = 0) {
  const key = imageKeysOf(p)[index];
  if (!key) return null;
  if (key.startsWith("https://") || key.startsWith("/")) return key;
  return `/api/merchandise/${p.id}/gambar?i=${index}`;
}

export function toMerchView(p: Product): MerchView {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    priceLabel: formatRupiah(p.displayPrice),
    imageUrl: productImageUrl(p),
    imageUrls: imageKeysOf(p).map((_, i) => productImageUrl(p, i)).filter((u): u is string => !!u),
    buyHref: `/api/merchandise/${p.id}/beli`,
  };
}
