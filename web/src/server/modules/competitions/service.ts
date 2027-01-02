import "server-only";
import { z } from "zod";
import type { CompetitionStatus } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db, type Tx } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { slugify } from "@/server/lib/codes";
import { isCurrentFreeEvidenceConfiguration } from "@/server/modules/registrations/policies";
import { isHttpGroupLink } from "@/lib/competition-policies";
import { TRYOUT_SUBTESTS } from "@/lib/tryout";
import { materializeTryout } from "@/server/modules/tryout/packages";

/** UI-ADM-05 Event & jadwal ujian per mapel. */

const date = z.coerce.date();
const groupLink = z
  .union([
    z.literal(""),
    z.string().trim().max(2048).url().refine(isHttpGroupLink, "Tautan grup harus menggunakan HTTP atau HTTPS"),
  ])
  .optional()
  .transform((value) => value || null);

export const competitionSchema = z
  .object({
    name: z.string().trim().min(3).max(150),
    slug: z.string().trim().max(80).optional(),
    description: z.string().trim().max(5000).optional(),
    registrationOpenAt: date,
    registrationCloseAt: date,
    eventStartAt: date,
    eventEndAt: date,
    groupLink,
    resultAnnounceAt: date.optional(),
    vipPrice: z.coerce.bigint().min(BigInt(0)),
    vipIncludedSubjects: z.number().int().min(0).max(20).default(5),
    vipExtraSubjectPrice: z.coerce.bigint().min(BigInt(0)).default(BigInt(10000)),
    maxSubjectsFree: z.number().int().min(1).max(20).default(5),
    maxSubjectsVip: z.number().int().min(1).max(20).default(10),
    freeRegistrationMode: z.enum(["AUTO_APPROVE", "REVIEW"]).default("REVIEW"),
    freeRegistrationEnabled: z.boolean().default(true),
    vipRegistrationEnabled: z.boolean().default(true),
    termsText: z.string().trim().max(20000).optional(),
    guidebookFileKey: z.string().optional(),
    paymentExpiryMinutes: z.number().int().min(5).max(1440).default(60),
    eventType: z.enum(["REGULER", "TRY_OUT"]).optional(),
    scoringMethod: z.enum(["WEIGHTED", "IRT_2PL"]).optional(),
    tryoutPackageId: z.string().uuid().nullish(),
  })
  .refine((v) => v.registrationCloseAt > v.registrationOpenAt, {
    path: ["registrationCloseAt"],
    message: "Penutupan pendaftaran harus setelah pembukaan",
  })
  .refine((v) => v.eventEndAt >= v.eventStartAt, { path: ["eventEndAt"], message: "Tanggal selesai tidak valid" });

export const competitionSubjectSchema = z
  .object({
    subjectId: z.string().uuid(),
    windowStartAt: date,
    startCloseAt: date,
    windowEndAt: date,
    durationMinutes: z.number().int().min(1).max(600).default(120),
    questionCount: z.number().int().min(1).max(200).default(30),
  })
  .refine((v) => v.windowStartAt <= v.startCloseAt && v.startCloseAt < v.windowEndAt, {
    path: ["windowEndAt"],
    message: "Urutan waktu: mulai ≤ batas mulai < selesai",
  });

/** Event yang tampil ke peserta (sudah terbit). */
export function listPublishedCompetitions() {
  return db.competition.findMany({
    where: { status: { in: ["PUBLISHED", "REGISTRATION_CLOSED", "ONGOING", "COMPLETED"] } },
    orderBy: { eventStartAt: "asc" },
    include: { subjects: { include: { subject: { include: { educationLevel: true } } }, orderBy: { windowStartAt: "asc" } } },
  });
}

export async function getCompetitionBySlug(slug: string) {
  const c = await db.competition.findUnique({
    where: { slug },
    include: {
      subjects: { include: { subject: { include: { educationLevel: true } } }, orderBy: { windowStartAt: "asc" } },
      freeRequirements: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
    },
  });
  if (!c) throw notFound("Event");
  return c;
}

/** Pendaftaran terbuka = PUBLISHED dan sekarang dalam periode pendaftaran. */
export function isRegistrationOpen(c: { status: CompetitionStatus; registrationOpenAt: Date | null; registrationCloseAt: Date | null }, now = new Date()) {
  return (
    c.status === "PUBLISHED" &&
    !!c.registrationOpenAt &&
    !!c.registrationCloseAt &&
    now >= c.registrationOpenAt &&
    now < c.registrationCloseAt
  );
}

export function listCompetitionsAdmin() {
  return db.competition.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { registrations: true, subjects: true } } },
  });
}

export async function saveCompetition(actor: Actor, raw: unknown, id?: string, afterSave?: (tx: Tx, competitionId: string) => Promise<void>) {
  const data = competitionSchema.parse(raw);
  const slug = slugify(data.slug || data.name);
  return db.$transaction(async (tx) => {
    const before = id ? await tx.competition.findUnique({ where: { id } }) : null;
    if (id && !before) throw notFound("Event");
    const priceChanged =
      before &&
      (before.vipPrice !== data.vipPrice ||
        before.vipIncludedSubjects !== data.vipIncludedSubjects ||
        before.vipExtraSubjectPrice !== data.vipExtraSubjectPrice);
    if (priceChanged) {
      const paid = await tx.registration.count({ where: { competitionId: id, registrationType: "VIP", status: { not: "DRAFT" } } });
      if (paid > 0) throw invalidState("Harga VIP tidak bisa diubah setelah ada pendaftar VIP.");
    }
    // Tipe event & metode penilaian: Try Out selalu IRT; tidak bisa diganti setelah terbit atau ada pendaftar.
    const eventType = data.eventType ?? before?.eventType ?? "REGULER";
    const isTryout = eventType === "TRY_OUT";
    const scoringMethod = isTryout ? "IRT_2PL" : data.scoringMethod ?? before?.scoringMethod ?? "WEIGHTED";
    const tryoutPackageId = isTryout ? (data.tryoutPackageId === undefined ? before?.tryoutPackageId ?? null : data.tryoutPackageId) : null;
    if (before) {
      const changed = before.eventType !== eventType || before.scoringMethod !== scoringMethod || before.tryoutPackageId !== tryoutPackageId;
      if (changed) {
        const registered = await tx.registration.count({ where: { competitionId: before.id } });
        if (before.status !== "DRAFT" || registered > 0) throw invalidState("Tipe event, sistem penilaian, dan paket soal hanya bisa diubah saat event masih Draf dan belum ada pendaftar.");
        if (before.eventType !== eventType) {
          const subjects = await tx.competitionSubject.findMany({ where: { competitionId: before.id }, select: { id: true } });
          if (eventType === "TRY_OUT" && subjects.length) throw invalidState("Hapus dulu jadwal mapel event ini sebelum mengubahnya menjadi Try Out.");
          // Jadwal Try Out dibuat otomatis dari paket, jadi aman dibuang saat kembali ke Reguler.
          if (before.eventType === "TRY_OUT") {
            await tx.competitionSubjectQuestion.deleteMany({ where: { competitionSubjectId: { in: subjects.map((s) => s.id) } } });
            await tx.competitionSubject.deleteMany({ where: { competitionId: before.id } });
          }
        }
      }
    }
    const values = {
      ...data,
      eventType,
      scoringMethod,
      tryoutPackageId,
      ...(isTryout ? { vipIncludedSubjects: TRYOUT_SUBTESTS.length, maxSubjectsFree: TRYOUT_SUBTESTS.length, maxSubjectsVip: TRYOUT_SUBTESTS.length } : {}),
    } as const;
    const row = id
      ? await tx.competition.update({ where: { id }, data: { ...values, slug, updatedById: actor.id } })
      : await tx.competition.create({ data: { ...values, slug, createdById: actor.id, updatedById: actor.id } });
    if (afterSave) await afterSave(tx, row.id);
    if (isTryout && row.status === "DRAFT") await materializeTryout(tx, row.id);
    else if (isTryout && row.eventStartAt && row.eventEndAt) {
      await tx.competitionSubject.updateMany({
        where: { competitionId: row.id },
        data: { windowStartAt: row.eventStartAt, startCloseAt: new Date(row.eventEndAt.getTime() - 60_000), windowEndAt: row.eventEndAt },
      });
    }
    await writeAudit(tx, { actor, action: id ? "COMPETITION.UPDATE" : "COMPETITION.CREATE", entityType: "competitions", entityId: row.id, before, after: row });
    return row;
  });
}

const TRANSITIONS: Record<CompetitionStatus, CompetitionStatus[]> = {
  DRAFT: ["PUBLISHED", "ARCHIVED"],
  PUBLISHED: ["REGISTRATION_CLOSED", "DRAFT"],
  REGISTRATION_CLOSED: ["ONGOING", "PUBLISHED", "ARCHIVED"],
  ONGOING: ["COMPLETED"],
  COMPLETED: ["ARCHIVED"],
  // Arsip bisa dipulihkan sebagai draf (mis. salah klik), lalu diterbitkan ulang lewat checklist.
  ARCHIVED: ["DRAFT"],
};

export async function changeCompetitionStatus(actor: Actor, id: string, next: CompetitionStatus, reason?: string) {
  return db.$transaction(async (tx) => {
    const c = await tx.competition.findUnique({ where: { id }, include: { _count: { select: { subjects: true } }, freeRequirements: { where: { isActive: true, isRequired: true }, orderBy: { sortOrder: "asc" } } } });
    if (!c) throw notFound("Event");
    if (!TRANSITIONS[c.status].includes(next)) {
      throw invalidState(`Status event tidak bisa diubah dari ${c.status} ke ${next}.`);
    }
    if (next === "PUBLISHED" && c.eventType === "TRY_OUT" && c.status === "DRAFT") {
      // Snapshot soal diambil ulang tepat sebelum terbit.
      await materializeTryout(tx, id);
      if ((await tx.competitionSubject.count({ where: { competitionId: id } })) !== TRYOUT_SUBTESTS.length) {
        throw new AppError("VALIDATION", "Pilih paket soal Try Out dan lengkapi waktu pelaksanaan sebelum menerbitkan.");
      }
    } else if (next === "PUBLISHED" && c._count.subjects === 0) {
      throw new AppError("VALIDATION", "Event harus punya minimal satu mata pelajaran sebelum diterbitkan.");
    }
    if (next === "PUBLISHED" && c.freeRegistrationEnabled && !isCurrentFreeEvidenceConfiguration(c.freeRequirements)) {
      throw new AppError("VALIDATION", "Lengkapi lima persyaratan Gratis event sebelum menerbitkan event.");
    }
    const row = await tx.competition.update({ where: { id }, data: { status: next, updatedById: actor.id } });
    await writeAudit(tx, { actor, action: "COMPETITION.STATUS", entityType: "competitions", entityId: id, before: { status: c.status }, after: { status: next }, reason });
    return row;
  });
}

/**
 * Hapus permanen sebuah event. Hanya untuk event Draf/Arsip yang belum pernah dipakai peserta:
 * begitu ada pendaftaran, sertifikat, atau pengumuman, datanya adalah catatan resmi
 * (pembayaran, hasil, sertifikat) sehingga event cukup diarsipkan.
 */
export async function deleteCompetition(actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const c = await tx.competition.findUnique({
      where: { id },
      include: {
        _count: { select: {
          registrations: true,
          certificates: true,
          announcements: { where: { deletedAt: null } },
          leaderboards: true,
          leaderboardPrizes: true,
          rewardWinners: true,
          pembahasanKeys: true,
        } },
      },
    });
    if (!c) throw notFound("Event");
    if (c.status !== "DRAFT" && c.status !== "ARCHIVED") throw invalidState("Hanya event Draf atau Arsip yang bisa dihapus. Tutup pendaftaran lalu arsipkan dulu.");
    if (c._count.registrations > 0) throw invalidState(`Event ini punya ${c._count.registrations} pendaftaran, jadi tidak bisa dihapus permanen. Arsipkan saja agar riwayat pembayaran & sertifikat tetap aman.`);
    if (c._count.certificates > 0) throw invalidState("Event ini sudah punya sertifikat terbit. Arsipkan saja.");
    if (c._count.announcements > 0) throw invalidState("Masih ada pengumuman yang terhubung ke event ini. Hapus atau pindahkan pengumumannya dulu.");
    if (c._count.rewardWinners > 0 || c._count.leaderboardPrizes > 0) throw invalidState("Event ini memiliki data hadiah atau pemenang. Arsipkan agar riwayat reward tetap aman.");
    if (c._count.leaderboards > 0) throw invalidState("Event ini masih terhubung ke konfigurasi leaderboard. Arsipkan saja agar konfigurasi dan riwayat tetap aman.");
    if (c._count.pembahasanKeys > 0) throw invalidState("Event ini memiliki kunci atau riwayat akses pembahasan. Arsipkan saja agar riwayat tetap aman.");
    const subjectIds = (await tx.competitionSubject.findMany({ where: { competitionId: id }, select: { id: true } })).map((s) => s.id);
    if (subjectIds.length) {
      const subjects = await tx.competitionSubject.findMany({
        where: { id: { in: subjectIds } },
        select: { _count: { select: {
          registrationSubjects: true,
          kisiClaims: true,
          pembahasanKeys: true,
          pembahasanUnlocks: true,
          examSessions: true,
          rankingRuns: true,
          certificates: true,
          rewardWinnerSubjects: true,
        } } },
      });
      if (subjects.some((subject) => Object.values(subject._count).some((count) => count > 0))) {
        throw invalidState("Jadwal event ini memiliki pendaftaran, klaim, sesi ujian, hasil, atau data hadiah. Arsipkan saja agar data historis tetap aman.");
      }
      await tx.competitionSubjectQuestion.deleteMany({ where: { competitionSubjectId: { in: subjectIds } } });
    }
    // Pengumuman yang sudah dihapus (soft delete) tidak boleh mengunci event; lepaskan tautannya.
    await tx.announcement.updateMany({ where: { competitionId: id, deletedAt: { not: null } }, data: { competitionId: null } });
    await tx.competitionSubject.deleteMany({ where: { competitionId: id } });
    await tx.freeRequirement.deleteMany({ where: { competitionId: id } });
    await tx.scoringRule.deleteMany({ where: { competitionId: id } });
    await tx.certificateTemplate.deleteMany({ where: { competitionId: id } });
    await tx.competition.delete({ where: { id } });
    await writeAudit(tx, { actor, action: "COMPETITION.DELETE", entityType: "competitions", entityId: id, before: { name: c.name, slug: c.slug, status: c.status } });
    return { id };
  });
}

/** Tambah/ubah jadwal satu mapel dalam event. */
export async function saveCompetitionSubject(actor: Actor, competitionId: string, raw: unknown) {
  const data = competitionSubjectSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const [event, subject] = await Promise.all([
      tx.competition.findUnique({ where: { id: competitionId }, select: { eventType: true } }),
      tx.subject.findUnique({ where: { id: data.subjectId }, select: { tryoutSubtest: true } }),
    ]);
    if (event?.eventType === "TRY_OUT") throw invalidState("Jadwal subtes Try Out dibuat otomatis dari paket soal.");
    if (subject && subject.tryoutSubtest !== null) throw new AppError("VALIDATION", "Mapel subtes Try Out hanya untuk event Try Out.");
    const existing = await tx.competitionSubject.findUnique({
      where: { competitionId_subjectId: { competitionId, subjectId: data.subjectId } },
    });
    if (existing?.packageStatus === "LOCKED" && existing.questionCount !== data.questionCount) {
      throw invalidState("Jumlah soal tidak bisa diubah: paket soal sudah dikunci.");
    }
    const row = existing
      ? await tx.competitionSubject.update({ where: { id: existing.id }, data })
      : await tx.competitionSubject.create({ data: { ...data, competitionId } });
    await writeAudit(tx, { actor, action: existing ? "COMPETITION_SUBJECT.UPDATE" : "COMPETITION_SUBJECT.CREATE", entityType: "competition_subjects", entityId: row.id, before: existing, after: row });
    return row;
  });
}

/** Aturan skor per tingkat kesulitan (WV-18). Validasi: menutupi 1..N tanpa celah/tumpang tindih. */
export const scoringRulesSchema = z
  .array(
    z.object({
      difficulty: z.enum(["EASY", "MEDIUM", "HARD", "VERY_HARD"]),
      numberFrom: z.number().int().min(1),
      numberTo: z.number().int().min(1),
      points: z.number().int().min(0).max(100),
    }),
  )
  .min(1);

export async function saveScoringRules(actor: Actor, competitionId: string, raw: unknown, totalQuestions: number) {
  const rules = scoringRulesSchema.parse(raw).sort((a, b) => a.numberFrom - b.numberFrom);
  let expected = 1;
  for (const r of rules) {
    if (r.numberFrom !== expected || r.numberTo < r.numberFrom) {
      throw new AppError("VALIDATION", `Rentang nomor soal harus berurutan tanpa celah (mulai dari ${expected}).`);
    }
    expected = r.numberTo + 1;
  }
  if (expected - 1 !== totalQuestions) {
    throw new AppError("VALIDATION", `Rentang harus menutupi nomor 1–${totalQuestions}.`);
  }
  return db.$transaction(async (tx) => {
    const locked = await tx.scoringRule.count({ where: { competitionId, lockedAt: { not: null } } });
    if (locked) throw invalidState("Aturan skor sudah dikunci bersama paket soal.");
    await tx.scoringRule.deleteMany({ where: { competitionId } });
    await tx.scoringRule.createMany({
      data: rules.map((r) => ({ ...r, competitionId, questionCount: r.numberTo - r.numberFrom + 1 })),
    });
    const maxPoints = rules.reduce((s, r) => s + (r.numberTo - r.numberFrom + 1) * r.points, 0);
    await writeAudit(tx, { actor, action: "SCORING_RULES.SAVE", entityType: "competitions", entityId: competitionId, after: { rules, maxPoints } });
    return { maxPoints };
  });
}
