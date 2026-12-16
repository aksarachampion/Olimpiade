import "server-only";
import { z } from "zod";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { slugify } from "@/server/lib/codes";
import { del } from "@/server/lib/blob";
import { notFound } from "@/server/lib/errors";
import { imageKeysOf } from "./view";

/** M-14 Katalog merchandise. Pembayaran & pesanan terjadi di Orderonline.id (DEC-20). */

/** Domain checkout yang diizinkan (DV-14). */
const CHECKOUT_DOMAINS = ["orderonline.id"];

export const productSchema = z.object({
  name: z.string().trim().min(3).max(150),
  description: z.string().trim().max(5000).optional(),
  displayPrice: z.coerce.bigint().min(BigInt(0)),
  imageFileKeys: z.array(z.string()).max(10).default([]),
  checkoutUrl: z
    .string()
    .url()
    .refine((u) => {
      const url = new URL(u);
      return url.protocol === "https:" && CHECKOUT_DOMAINS.some((d) => url.hostname === d || url.hostname.endsWith(`.${d}`));
    }, "Tautan checkout harus HTTPS dari Orderonline.id"),
  isFeaturedUpsell: z.boolean().default(false),
  status: z.enum(["DRAFT", "ACTIVE", "INACTIVE"]).default("DRAFT"),
  sortOrder: z.number().int().min(0).default(0),
});

export function listActiveProducts() {
  return db.merchandiseProduct.findMany({ where: { status: "ACTIVE", deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] });
}

export function listProductsAdmin() {
  return db.merchandiseProduct.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } });
}

export async function saveProduct(actor: Actor, raw: unknown, id?: string) {
  const data = productSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const before = id ? await tx.merchandiseProduct.findFirst({ where: { id, deletedAt: null } }) : null;
    if (id && !before) throw notFound("Produk");
    const row = id
      ? await tx.merchandiseProduct.update({ where: { id }, data: { ...data, updatedById: actor.id } })
      : await tx.merchandiseProduct.create({ data: { ...data, slug: slugify(data.name), createdById: actor.id, updatedById: actor.id } });
    await writeAudit(tx, { actor, action: id ? "MERCH.UPDATE" : "MERCH.CREATE", entityType: "merchandise_products", entityId: row.id, before, after: row });
    return row;
  });
}

/** Klik "Beli" → hitung klik lalu arahkan ke Orderonline.id. */
export async function trackClick(id: string) {
  const p = await db.merchandiseProduct.update({ where: { id }, data: { clickCount: { increment: 1 } }, select: { checkoutUrl: true } });
  return p.checkoutUrl;
}

const BLOB_KEY = /^merchandise\/[\w.-]+$/;

/**
 * Hapus produk (soft delete): `deletedAt` diisi sehingga produk hilang dari katalog peserta
 * dan daftar admin; baris tetap ada untuk audit. Slug diberi akhiran supaya nama yang sama
 * bisa dipakai lagi untuk produk baru. Foto di Blob dihapus setelah transaksi, hanya kunci
 * `merchandise/...` yang tidak dipakai produk lain.
 */
export async function deleteProduct(actor: Actor, id: string) {
  const { before, keys } = await db.$transaction(async (tx) => {
    const before = await tx.merchandiseProduct.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw notFound("Produk");
    const row = await tx.merchandiseProduct.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        status: "INACTIVE",
        isFeaturedUpsell: false,
        imageFileKeys: [],
        slug: `${before.slug.slice(0, 80)}--dihapus-${id.slice(-8)}`,
        updatedById: actor.id,
      },
    });
    await writeAudit(tx, { actor, action: "MERCH.DELETE", entityType: "merchandise_products", entityId: id, before, after: row });
    return { before, keys: imageKeysOf(before) };
  });

  const removable: string[] = [];
  for (const key of keys.filter((k) => BLOB_KEY.test(k))) {
    // Jangan hapus foto yang masih dirujuk produk lain (mis. hasil salin isian).
    const usedElsewhere = await db.merchandiseProduct.count({
      where: { id: { not: id }, imageFileKeys: { array_contains: [key] } },
    });
    if (usedElsewhere === 0) removable.push(key);
  }
  await Promise.all(removable.map((key) => del(key).catch(() => undefined)));
  return { id: before.id, deleted: true };
}
