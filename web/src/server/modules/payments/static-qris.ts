import { access, readFile } from "node:fs/promises";
import path from "node:path";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { del } from "@/server/lib/blob";
import { getSetting } from "@/server/lib/settings";

/** QRIS statis panitia yang disimpan di folder public (sumber utama pembayaran manual). */
export const PUBLIC_STATIC_QRIS_FILE = "qris.jpeg";

/**
 * Nilai pengaturan `payment.static_qris_file_key` setelah Super Admin menekan "Hapus QRIS".
 * Berbeda dari nilai kosong (belum pernah diatur): QRIS dinyatakan tidak tersedia, termasuk
 * berkas cadangan di folder public, sampai gambar baru diunggah.
 */
export const QRIS_REMOVED = "__removed__";

const UPLOAD_PREFIX = "payment-settings/static-qris/";

function publicQrisPath() {
  return path.join(process.cwd(), "public", PUBLIC_STATIC_QRIS_FILE);
}

export type StaticQrisSource = { kind: "upload"; key: string } | { kind: "public" } | null;

/** Sumber QRIS yang berlaku: unggahan Super Admin, berkas di folder public, atau null (tidak ada / sudah dihapus). */
export async function resolveStaticQris(): Promise<StaticQrisSource> {
  const key = await getSetting("payment.static_qris_file_key");
  if (key === QRIS_REMOVED) return null;
  if (key) return { kind: "upload", key };
  try {
    await access(publicQrisPath());
    return { kind: "public" };
  } catch {
    return null;
  }
}

/** QRIS dianggap tersedia bila pengaturan Super Admin terisi, atau berkas di folder public ada (dan belum dihapus). */
export async function staticQrisConfigured() {
  return (await resolveStaticQris()) !== null;
}

/** Baca berkas QRIS dari folder public; null bila tidak ditemukan. */
export async function readPublicStaticQris() {
  try {
    return await readFile(publicQrisPath());
  } catch {
    return null;
  }
}

/**
 * "Hapus QRIS" (Super Admin): tandai QRIS tidak tersedia + audit dalam satu transaksi,
 * lalu hapus berkas unggahan lama dari Blob (berkas folder public tidak disentuh).
 * Tagihan baru ditolak sampai QRIS baru diunggah; peserta melihat pesan "QRIS belum tersedia".
 */
export async function removeStaticQris(actor: Actor, reason: string) {
  const previousKey = await db.$transaction(async (tx) => {
    const key = "payment.static_qris_file_key";
    const before = await tx.setting.findUnique({ where: { key } });
    await tx.setting.upsert({
      where: { key },
      create: { key, value: QRIS_REMOVED, updatedById: actor.id },
      update: { value: QRIS_REMOVED, updatedById: actor.id },
    });
    await writeAudit(tx, {
      actor,
      action: "SETTING.QRIS_DELETE",
      entityType: "settings",
      entityId: key,
      before: before?.value,
      after: QRIS_REMOVED,
      reason,
    });
    return typeof before?.value === "string" ? before.value : "";
  });
  if (previousKey.startsWith(UPLOAD_PREFIX)) await del(previousKey).catch(() => undefined);
  return { configured: false };
}
