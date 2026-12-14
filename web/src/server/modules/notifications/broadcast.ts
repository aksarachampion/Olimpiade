import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError } from "@/server/lib/errors";
import { TEMPLATES } from "./service";

/**
 * Broadcast notifikasi in-app dari admin (Admin → Notifikasi).
 * Email belum tersedia (belum ada penyedia email), jadi hanya kanal IN_APP yang dibuat.
 */

export const BROADCAST_CODE = "ADMIN_BROADCAST" satisfies keyof typeof TEMPLATES;
const AUDIT_ACTION = "NOTIFICATION.BROADCAST";
const BATCH_SIZE = 1000;
/** Batas aman satu kali kirim (seluruh peserta saat ini jauh di bawah angka ini). */
const MAX_RECIPIENTS = 100_000;

const REG_STATUSES = ["DRAFT", "AWAITING_PAYMENT", "PENDING_REVIEW", "ACTIVE", "REJECTED", "CANCELLED"] as const;
const REG_STATUS_LABEL: Record<(typeof REG_STATUSES)[number], string> = {
  DRAFT: "draf",
  AWAITING_PAYMENT: "menunggu bayar",
  PENDING_REVIEW: "menunggu tinjauan",
  ACTIVE: "aktif",
  REJECTED: "ditolak",
  CANCELLED: "dibatalkan",
};

const optionalId = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined)
  .pipe(z.string().uuid("ID tidak valid").optional());

/** Filter audiens. Semua filter opsional dan saling menyempitkan (AND). */
export const audienceSchema = z.object({
  competitionId: optionalId,
  registrationType: z.enum(["FREE", "VIP"]).optional(),
  registrationStatus: z.enum(REG_STATUSES).optional(),
  educationLevelId: optionalId,
});
export type Audience = z.infer<typeof audienceSchema>;

/** Hanya path internal: diawali "/" tapi bukan "//" (protokol-relatif) dan tanpa backslash. */
const internalPath = z
  .string()
  .trim()
  .max(300, "Tautan maksimal 300 karakter")
  .refine((v) => v === "" || (/^\/(?![/\\])/.test(v) && !/[\\\s]/.test(v)), {
    message: "Tautan harus path internal yang diawali \"/\", mis. /kompetisi",
  });

export const broadcastSchema = audienceSchema.extend({
  title: z.string({ error: "Judul wajib diisi" }).trim().min(3, "Judul minimal 3 karakter").max(150, "Judul maksimal 150 karakter"),
  body: z.string({ error: "Isi pesan wajib diisi" }).trim().min(5, "Isi minimal 5 karakter").max(2000, "Isi maksimal 2.000 karakter"),
  linkUrl: internalPath.optional(),
  /** Jumlah penerima yang dilihat admin di dialog konfirmasi; bila berbeda, kirim dibatalkan. */
  expectedCount: z.coerce.number().int().min(0).optional(),
});

/** Penerima = akun peserta yang tidak dinonaktifkan/ditangguhkan/dianonimkan. */
export function audienceWhere(a: Audience): Prisma.UserWhereInput {
  const where: Prisma.UserWhereInput = {
    role: "PARTICIPANT",
    anonymizedAt: null,
    status: { notIn: ["DEACTIVATED", "SUSPENDED"] },
  };
  const byRegistration = a.competitionId || a.registrationType || a.registrationStatus;
  if (byRegistration) {
    // Jenjang ikut ke pendaftaran yang sama (jenjang saat mendaftar event itu).
    where.registrations = {
      some: {
        ...(a.competitionId ? { competitionId: a.competitionId } : {}),
        ...(a.registrationType ? { registrationType: a.registrationType } : {}),
        ...(a.registrationStatus ? { status: a.registrationStatus } : {}),
        ...(a.educationLevelId ? { educationLevelId: a.educationLevelId } : {}),
      },
    };
  } else if (a.educationLevelId) {
    where.profile = { is: { educationLevelId: a.educationLevelId } };
  }
  return where;
}

/** Ringkasan audiens yang mudah dibaca (disimpan di audit & ditampilkan di riwayat). */
async function describeAudience(a: Audience) {
  const [competition, level] = await Promise.all([
    a.competitionId ? db.competition.findUnique({ where: { id: a.competitionId }, select: { name: true } }) : null,
    a.educationLevelId ? db.educationLevel.findUnique({ where: { id: a.educationLevelId }, select: { name: true } }) : null,
  ]);
  if (a.competitionId && !competition) throw new AppError("VALIDATION", "Event tidak ditemukan.", { competitionId: "Event tidak ditemukan" });
  if (a.educationLevelId && !level) throw new AppError("VALIDATION", "Jenjang tidak ditemukan.", { educationLevelId: "Jenjang tidak ditemukan" });
  const parts = [competition ? `Peserta ${competition.name}` : a.registrationType || a.registrationStatus ? "Peserta semua event" : "Semua peserta"];
  if (a.registrationType) parts.push(a.registrationType === "VIP" ? "VIP" : "Gratis");
  if (a.registrationStatus) parts.push(`status ${REG_STATUS_LABEL[a.registrationStatus]}`);
  if (level) parts.push(level.name);
  return parts.join(" · ");
}

export async function countAudience(raw: unknown) {
  const a = audienceSchema.parse(raw);
  const [count, label] = await Promise.all([db.user.count({ where: audienceWhere(a) }), describeAudience(a)]);
  return { count, label };
}

export async function sendBroadcast(actor: Actor, raw: unknown) {
  const input = broadcastSchema.parse(raw);
  const audience: Audience = {
    competitionId: input.competitionId,
    registrationType: input.registrationType,
    registrationStatus: input.registrationStatus,
    educationLevelId: input.educationLevelId,
  };
  const label = await describeAudience(audience);
  const users = await db.user.findMany({ where: audienceWhere(audience), select: { id: true }, orderBy: { id: "asc" } });
  if (users.length === 0) throw new AppError("INVALID_STATE", "Tidak ada penerima yang sesuai filter.");
  if (users.length > MAX_RECIPIENTS) throw new AppError("INVALID_STATE", `Penerima terlalu banyak (maks. ${MAX_RECIPIENTS.toLocaleString("id-ID")}). Persempit filter.`);
  if (input.expectedCount !== undefined && input.expectedCount !== users.length) {
    throw new AppError(
      "CONFLICT",
      `Jumlah penerima berubah (${input.expectedCount.toLocaleString("id-ID")} → ${users.length.toLocaleString("id-ID")}). Periksa lagi lalu kirim ulang.`,
    );
  }

  const broadcastId = randomUUID();
  // Satu cap waktu untuk semua baris: riwayat mengelompokkan broadcast berdasarkan (judul, waktu).
  const sentAt = new Date();
  const linkUrl = input.linkUrl || TEMPLATES.ADMIN_BROADCAST.link;
  const base = {
    channel: "IN_APP" as const,
    templateCode: BROADCAST_CODE,
    title: input.title,
    body: input.body,
    linkUrl,
    deliveryStatus: "SENT" as const,
    sentAt,
    createdAt: sentAt,
  };

  await db.$transaction(
    async (tx) => {
      for (let i = 0; i < users.length; i += BATCH_SIZE) {
        await tx.notification.createMany({ data: users.slice(i, i + BATCH_SIZE).map((u) => ({ ...base, userId: u.id })) });
      }
      await writeAudit(tx, {
        actor,
        action: AUDIT_ACTION,
        entityType: "notification_broadcast",
        entityId: broadcastId,
        after: { title: input.title, body: input.body, linkUrl, audience, audienceLabel: label, recipients: users.length, sentAt: sentAt.toISOString(), channel: "IN_APP" },
      });
    },
    { timeout: 60_000, maxWait: 10_000 },
  );

  return { broadcastId, recipients: users.length, sentAt: sentAt.toISOString(), audienceLabel: label };
}

type AuditAfter = { title?: string; sentAt?: string; audienceLabel?: string };

/** Riwayat broadcast: dikelompokkan dari tabel notifikasi + dilengkapi data audit (audiens, pengirim). */
export async function listBroadcasts(take = 100) {
  const groups = await db.notification.groupBy({
    by: ["title", "body", "linkUrl", "createdAt"],
    where: { templateCode: BROADCAST_CODE, channel: "IN_APP" },
    _count: { _all: true, readAt: true },
    orderBy: { createdAt: "desc" },
    take,
  });
  const audits = await db.auditLog.findMany({
    where: { action: AUDIT_ACTION },
    orderBy: { createdAt: "desc" },
    take: take * 2,
    select: { afterData: true, actor: { select: { name: true } } },
  });
  const meta = new Map<string, { audienceLabel: string | null; sentBy: string | null }>();
  for (const a of audits) {
    const after = (a.afterData ?? {}) as AuditAfter;
    if (after.sentAt) meta.set(`${after.sentAt}|${after.title}`, { audienceLabel: after.audienceLabel ?? null, sentBy: a.actor?.name ?? null });
  }
  return groups.map((g) => {
    const sentAt = g.createdAt.toISOString();
    const m = meta.get(`${sentAt}|${g.title}`);
    return {
      key: `${sentAt}|${g.title}`,
      title: g.title,
      body: g.body,
      linkUrl: g.linkUrl,
      sentAt,
      recipients: g._count._all,
      read: g._count.readAt,
      audienceLabel: m?.audienceLabel ?? null,
      sentBy: m?.sentBy ?? null,
    };
  });
}

/** Opsi filter untuk formulir. */
export async function broadcastOptions() {
  const [competitions, levels] = await Promise.all([
    db.competition.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, name: true } }),
    db.educationLevel.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
  ]);
  return { competitions, levels };
}
