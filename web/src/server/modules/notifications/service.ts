import "server-only";
import { db, type Tx } from "@/server/db";
import { notFound } from "@/server/lib/errors";

/** Template notifikasi (judul & isi) — satu tempat supaya konsisten. */
export const TEMPLATES = {
  REGISTRATION_SUBMITTED: { title: "Pendaftaran diterima", link: "/kompetisi" },
  REGISTRATION_ACTIVE: { title: "Pendaftaran berhasil", link: "/kompetisi" },
  REGISTRATION_REJECTED: { title: "Syarat pendaftaran ditolak", link: "/event" },
  PAYMENT_PAID: { title: "Pembayaran berhasil — kamu peserta VIP", link: "/kompetisi" },
  PAYMENT_EXPIRED: { title: "Tagihan pembayaran kedaluwarsa", link: "/event" },
  PAYMENT_REJECTED: { title: "Bukti pembayaran perlu diperbaiki", link: "/pembayaran" },
  EXAM_REMINDER: { title: "Pengingat ujian", link: "/beranda" },
  EXAM_SUBMITTED: { title: "Jawaban berhasil dikirim", link: "/kompetisi" },
  RESULT_PUBLISHED: { title: "Hasil ujian sudah keluar", link: "/hasil" },
  CERTIFICATE_ISSUED: { title: "Sertifikat siap diunduh", link: "/sertifikat" },
  ANNOUNCEMENT: { title: "Pengumuman baru", link: "/pengumuman" },
  VIP_MATERIAL_READY: { title: "Kisi-kisi VIP sudah tersedia", link: "/kompetisi#kisi-vip" },
  /** Broadcast manual dari admin (Admin → Notifikasi); judul diisi admin. */
  ADMIN_BROADCAST: { title: "Info dari panitia", link: "/notifikasi" },
} as const;

export type TemplateCode = keyof typeof TEMPLATES;

/**
 * Buat notifikasi in-app. Email dikirim oleh worker terpisah yang membaca
 * baris channel=EMAIL berstatus PENDING (belum diimplementasi: butuh layanan email).
 */
export async function notify(
  client: Tx,
  userId: string,
  code: TemplateCode,
  body: string,
  opts: { linkUrl?: string; title?: string; email?: boolean } = {},
) {
  const t = TEMPLATES[code];
  const base = {
    userId,
    templateCode: code,
    title: opts.title ?? t.title,
    body,
    linkUrl: opts.linkUrl ?? t.link,
  };
  await client.notification.create({ data: { ...base, channel: "IN_APP", deliveryStatus: "SENT", sentAt: new Date() } });
  if (opts.email) {
    await client.notification.create({ data: { ...base, channel: "EMAIL" } });
  }
}

export async function listMyNotifications(userId: string, opts: { unreadOnly?: boolean; take?: number } = {}) {
  return db.notification.findMany({
    where: { userId, channel: "IN_APP", ...(opts.unreadOnly ? { readAt: null } : {}) },
    orderBy: { createdAt: "desc" },
    take: opts.take ?? 50,
  });
}

export async function countUnread(userId: string) {
  return db.notification.count({ where: { userId, channel: "IN_APP", readAt: null } });
}

export async function markRead(userId: string, notificationId: string) {
  const res = await db.notification.updateMany({
    where: { id: notificationId, userId, readAt: null },
    data: { readAt: new Date(), deliveryStatus: "READ" },
  });
  if (res.count === 0) {
    const exists = await db.notification.count({ where: { id: notificationId, userId } });
    if (!exists) throw notFound("Notifikasi");
  }
}

export async function markAllRead(userId: string) {
  await db.notification.updateMany({
    where: { userId, channel: "IN_APP", readAt: null },
    data: { readAt: new Date(), deliveryStatus: "READ" },
  });
}
