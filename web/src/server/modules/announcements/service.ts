import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { randomCode, slugify } from "@/server/lib/codes";
import { invalidState, notFound } from "@/server/lib/errors";
import { notify } from "@/server/modules/notifications/service";

/** M-13 Pengumuman (UI-ADM-17). Isi disimpan sebagai teks biasa/markdown; ditampilkan tanpa HTML mentah (DV-15). */

export const announcementSchema = z
  .object({
    title: z.string().trim().min(5).max(200),
    body: z.string().trim().min(10).max(20000),
    audience: z.enum(["PUBLIC", "PARTICIPANTS", "REGISTERED_IN_COMPETITION"]).default("PUBLIC"),
    competitionId: z.string().uuid().nullable().optional(),
    educationLevelId: z.string().uuid().nullable().optional(),
    pinned: z.boolean().default(false),
  })
  .refine((a) => a.audience !== "REGISTERED_IN_COMPETITION" || !!a.competitionId, {
    path: ["competitionId"],
    message: "Pilih event untuk audiens peserta event",
  });

export async function saveAnnouncement(actor: Actor, raw: unknown, id?: string) {
  const data = announcementSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const before = id ? await tx.announcement.findFirst({ where: { id, deletedAt: null } }) : null;
    if (id && !before) throw notFound("Pengumuman");
    const row = id
      ? await tx.announcement.update({ where: { id }, data })
      : await tx.announcement.create({ data: { ...data, slug: `${slugify(data.title)}-${randomCode(4).toLowerCase()}`, createdById: actor.id } });
    await writeAudit(tx, { actor, action: id ? "ANNOUNCEMENT.UPDATE" : "ANNOUNCEMENT.CREATE", entityType: "announcements", entityId: row.id, before, after: row });
    return row;
  });
}

/** Terbitkan + kirim notifikasi ke audiens yang sesuai. */
export async function publishAnnouncement(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const a = await tx.announcement.findFirst({ where: { id, deletedAt: null } });
    if (!a) throw notFound("Pengumuman");
    if (a.status === "PUBLISHED") throw invalidState("Pengumuman sudah terbit.");
    const row = await tx.announcement.update({ where: { id }, data: { status: "PUBLISHED", publishedAt: new Date() } });

    if (a.audience !== "PUBLIC") {
      const recipients = await tx.user.findMany({
        where: {
          role: "PARTICIPANT",
          status: "ACTIVE",
          ...(a.audience === "REGISTERED_IN_COMPETITION"
            ? { registrations: { some: { competitionId: a.competitionId!, status: "ACTIVE" } } }
            : {}),
          ...(a.educationLevelId ? { profile: { educationLevelId: a.educationLevelId } } : {}),
        },
        select: { id: true },
      });
      for (const u of recipients) {
        await notify(tx, u.id, "ANNOUNCEMENT", a.title, { linkUrl: `/pengumuman/${a.slug}`, title: "Pengumuman baru" });
      }
    }
    await writeAudit(tx, { actor, action: "ANNOUNCEMENT.PUBLISH", entityType: "announcements", entityId: id });
    return row;
  });
}

export async function archiveAnnouncement(actor: Actor, id: string, remove = false) {
  return db.$transaction(async (tx) => {
    const current = await tx.announcement.findFirst({ where: { id, deletedAt: null }, select: { id: true, slug: true } });
    if (!current) throw notFound("Pengumuman");
    const row = await tx.announcement.update({ where: { id }, data: remove ? { deletedAt: new Date() } : { status: "ARCHIVED" } });
    // Hapus: notifikasi yang menautkan ke pengumuman ini diarahkan ke daftar pengumuman supaya
    // tidak jadi tautan mati. (Arsip tidak diubah: pengumuman arsip masih bisa diterbitkan ulang.)
    let relinked = 0;
    if (remove) {
      const path = `/pengumuman/${current.slug}`;
      relinked = (
        await tx.notification.updateMany({
          where: { OR: [{ linkUrl: path }, { linkUrl: { startsWith: `${path}?` } }, { linkUrl: { startsWith: `${path}#` } }] },
          data: { linkUrl: "/pengumuman" },
        })
      ).count;
    }
    await writeAudit(tx, {
      actor,
      action: remove ? "ANNOUNCEMENT.DELETE" : "ANNOUNCEMENT.ARCHIVE",
      entityType: "announcements",
      entityId: id,
      ...(remove ? { after: { deleted: true, notificationsRelinked: relinked } } : {}),
    });
    return row;
  });
}

/** Pengumuman yang boleh dilihat peserta (umum + sesuai jenjang/event). */
export async function listAnnouncementsForUser(userId: string | null) {
  const profile = userId ? await db.participantProfile.findUnique({ where: { userId }, select: { educationLevelId: true } }) : null;
  const myCompetitions = userId
    ? (await db.registration.findMany({ where: { userId, status: "ACTIVE" }, select: { competitionId: true } })).map((r) => r.competitionId)
    : [];
  const where: Prisma.AnnouncementWhereInput = {
    status: "PUBLISHED",
    deletedAt: null,
    AND: [
      { OR: [{ educationLevelId: null }, ...(profile?.educationLevelId ? [{ educationLevelId: profile.educationLevelId }] : [])] },
      {
        OR: [
          { audience: "PUBLIC" },
          ...(userId ? [{ audience: "PARTICIPANTS" as const }] : []),
          ...(myCompetitions.length ? [{ audience: "REGISTERED_IN_COMPETITION" as const, competitionId: { in: myCompetitions } }] : []),
        ],
      },
    ],
  };
  return db.announcement.findMany({ where, orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }], take: 100 });
}

export async function getAnnouncementBySlug(slug: string) {
  const a = await db.announcement.findFirst({ where: { slug, status: "PUBLISHED", deletedAt: null } });
  if (!a) throw notFound("Pengumuman");
  return a;
}
