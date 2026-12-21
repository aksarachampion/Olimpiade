import "server-only";
import { z } from "zod";
import type { Actor } from "@/server/auth/session";
import { db, type Tx } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { extraPaidSubjects, hasKisiEntitlement, kisiAllowance, KISI_QUOTA_MAX, KISI_QUOTA_MIN } from "@/server/modules/registrations/policies";

/**
 * Sub-event "kisi-kisi gratis".
 * - Berlaku untuk N pendaftar pertama per event, Gratis maupun VIP (competitions.kisi_quota, 250–500, default 300).
 * - "Pendaftar pertama" = urutan pendaftaran yang sudah AKTIF (VIP lunas / Gratis disetujui),
 *   diurutkan dari waktu pengajuan. Hak yang sudah diberikan tidak dicabut.
 * - Jatah mapel: VIP 2 (kisi_vip_count), Gratis 1 (kisi_free_count), +1 untuk tiap mapel tambahan
 *   berbayar (+Rp10.000). Peserta memilih sendiri dari mapel yang ia ikuti; pilihan final.
 * - Admin mengunggah satu berkas kisi-kisi per mapel event.
 */

/**
 * Beri hak kisi-kisi ke pendaftar aktif terawal selama kuota masih ada. Wajib di dalam transaksi.
 * Baris event dikunci (FOR UPDATE) agar dua aktivasi bersamaan tidak melebihi kuota.
 */
export async function grantKisiSlots(tx: Tx, competitionId: string) {
  const rows = await tx.$queryRaw<{ kisi_quota: number }[]>`
    SELECT kisi_quota FROM competitions WHERE id = ${competitionId}::uuid FOR UPDATE`;
  if (!rows.length) return 0;
  const quota = rows[0].kisi_quota;
  const granted = await tx.registration.count({ where: { competitionId, kisiGrantedAt: { not: null } } });
  const room = quota - granted;
  if (room <= 0) return 0;
  const next = await tx.registration.findMany({
    where: { competitionId, status: "ACTIVE", kisiGrantedAt: null },
    orderBy: [{ submittedAt: "asc" }, { createdAt: "asc" }],
    take: room,
    select: { id: true },
  });
  if (!next.length) return 0;
  await tx.registration.updateMany({ where: { id: { in: next.map((r) => r.id) } }, data: { kisiGrantedAt: new Date() } });
  return next.length;
}

export async function kisiQuotaInfo(competitionId: string) {
  const c = await db.competition.findUnique({
    where: { id: competitionId },
    select: { kisiQuota: true, kisiVipCount: true, kisiFreeCount: true },
  });
  if (!c) throw notFound("Event");
  const granted = await db.registration.count({ where: { competitionId, kisiGrantedAt: { not: null } } });
  return { ...c, granted, remaining: Math.max(0, c.kisiQuota - granted) };
}

/** Status kisi-kisi milik peserta untuk satu pendaftaran. */
export async function getMyKisi(userId: string, registrationId: string) {
  const reg = await db.registration.findFirst({
    where: { id: registrationId, userId },
    include: {
      competition: { select: { name: true, kisiQuota: true, kisiVipCount: true, kisiFreeCount: true, vipIncludedSubjects: true } },
      subjects: { include: { competitionSubject: { include: { subject: true } } } },
      kisiClaims: { include: { competitionSubject: { include: { subject: true } } } },
      payments: { where: { purpose: "REGISTRATION", status: "PAID" }, select: { amount: true } },
    },
  });
  if (!reg) throw notFound("Pendaftaran");
  const configuredAllowance = reg.registrationType === "VIP" ? reg.competition.kisiVipCount : reg.competition.kisiFreeCount;
  const extra = extraPaidSubjects(reg.registrationType, reg.subjects.length, reg.competition.vipIncludedSubjects);
  const allowance = kisiAllowance(reg.registrationType, configuredAllowance, extra);
  const paymentVerified = (reg.registrationType === "FREE" && reg.priceAmount === BigInt(0)) || reg.payments.some((payment) => payment.amount === reg.priceAmount);
  return {
    id: reg.id,
    competitionName: reg.competition.name,
    kisiQuota: reg.competition.kisiQuota,
    slotGranted: !!reg.kisiGrantedAt,
    extraSubjects: extra,
    registrationType: reg.registrationType,
    registrationStatus: reg.status,
    eligible: hasKisiEntitlement({ status: reg.status, registrationType: reg.registrationType, earlySlotGranted: !!reg.kisiGrantedAt, priceAmount: reg.priceAmount, paidAmounts: reg.payments.map((payment) => payment.amount) }),
    paymentVerified,
    allowance,
    remaining: Math.max(0, allowance - reg.kisiClaims.length),
    claims: reg.kisiClaims.map((k) => ({
      id: k.id,
      competitionSubjectId: k.competitionSubjectId,
      subject: k.competitionSubject.subject.name,
      ready: !!k.competitionSubject.kisiFileKey,
    })),
    options: reg.subjects.map((s) => ({ competitionSubjectId: s.competitionSubjectId, subject: s.competitionSubject.subject.name })),
  };
}

/** Daftar hak kisi-kisi selalu berdasarkan pendaftaran milik session peserta. */
export async function listMyKisi(userId: string) {
  const registrations = await db.registration.findMany({
    where: { userId, status: { not: "CANCELLED" } },
    orderBy: [{ submittedAt: "desc" }, { createdAt: "desc" }],
    select: { id: true },
  });
  return Promise.all(registrations.map(({ id }) => getMyKisi(userId, id)));
}

export const claimKisiSchema = z.object({
  registrationId: z.string().uuid(),
  competitionSubjectIds: z.array(z.string().uuid()).min(1, "Pilih mapel kisi-kisi"),
});

/** Peserta memilih mapel kisi-kisi (sesuai jatah). Pilihan final. */
export async function claimKisi(actor: Actor, raw: unknown) {
  const input = claimKisiSchema.parse(raw);
  const ids = [...new Set(input.competitionSubjectIds)];
  return db.$transaction(async (tx) => {
    // Kunci baris pendaftaran: dua klaim bersamaan tidak boleh melampaui jatah.
    await tx.$executeRaw`SELECT 1 FROM registrations WHERE id = ${input.registrationId}::uuid AND user_id = ${actor.id}::uuid FOR UPDATE`;
    const reg = await tx.registration.findFirst({
      where: { id: input.registrationId, userId: actor.id },
      include: { competition: true, subjects: { select: { competitionSubjectId: true } }, kisiClaims: true, payments: { where: { purpose: "REGISTRATION", status: "PAID" }, select: { amount: true } } },
    });
    if (!reg) throw notFound("Pendaftaran");
    if (reg.status !== "ACTIVE") throw invalidState("Kisi-kisi bisa dipilih setelah pendaftaranmu aktif.");
    if (!reg.kisiGrantedAt) throw invalidState(`Kisi-kisi gratis hanya untuk ${reg.competition.kisiQuota} pendaftar pertama.`);
    if (!hasKisiEntitlement({ status: reg.status, registrationType: reg.registrationType, earlySlotGranted: !!reg.kisiGrantedAt, priceAmount: reg.priceAmount, paidAmounts: reg.payments.map((payment) => payment.amount) })) {
      throw invalidState("Pembayaran pendaftaran belum terverifikasi.");
    }

    const owned = new Set(reg.subjects.map((s) => s.competitionSubjectId));
    const already = new Set(reg.kisiClaims.map((k) => k.competitionSubjectId));
    for (const id of ids) {
      if (!owned.has(id)) throw new AppError("VALIDATION", "Kisi-kisi hanya untuk mapel yang kamu ikuti.");
      if (already.has(id)) throw new AppError("CONFLICT", "Mapel ini sudah dipilih.");
    }
    const configuredAllowance = reg.registrationType === "VIP" ? reg.competition.kisiVipCount : reg.competition.kisiFreeCount;
    const allowance = kisiAllowance(reg.registrationType, configuredAllowance, extraPaidSubjects(reg.registrationType, reg.subjects.length, reg.competition.vipIncludedSubjects));
    if (already.size + ids.length > allowance) {
      throw new AppError("VALIDATION", `Jatah kisi-kisimu ${allowance} mapel (sisa ${Math.max(0, allowance - already.size)}).`);
    }
    await tx.kisiClaim.createMany({ data: ids.map((competitionSubjectId) => ({ registrationId: reg.id, competitionSubjectId })) });
    await writeAudit(tx, { actor, action: "KISI.CLAIM", entityType: "registrations", entityId: reg.id, after: { subjects: ids } });
    return { claimed: ids.length };
  });
}

/** Ambil kunci berkas kisi-kisi untuk diunduh (dicatat jumlah unduhan). */
export async function getKisiDownload(actor: Actor, claimId: string) {
  const k = await db.kisiClaim.findFirst({
    where: { id: claimId, registration: { userId: actor.id, status: "ACTIVE" } },
    include: { competitionSubject: { include: { subject: true } }, registration: { include: { competition: true, payments: { where: { purpose: "REGISTRATION", status: "PAID" }, select: { amount: true } } } } },
  });
  if (!k) throw notFound("Kisi-kisi");
  if (!hasKisiEntitlement({ status: k.registration.status, registrationType: k.registration.registrationType, earlySlotGranted: !!k.registration.kisiGrantedAt, priceAmount: k.registration.priceAmount, paidAmounts: k.registration.payments.map((payment) => payment.amount) })) throw notFound("Kisi-kisi");
  if (!k.competitionSubject.kisiFileKey) throw invalidState(`Kisi-kisi ${k.competitionSubject.subject.name} belum diunggah panitia.`);
  await db.kisiClaim.update({ where: { id: k.id }, data: { downloadCount: { increment: 1 } } });
  return { fileKey: k.competitionSubject.kisiFileKey, subject: k.competitionSubject.subject.name };
}

export const kisiConfigSchema = z.object({
  kisiQuota: z.number().int().min(KISI_QUOTA_MIN, `Kuota kisi-kisi minimal ${KISI_QUOTA_MIN}`).max(KISI_QUOTA_MAX, `Kuota kisi-kisi maksimal ${KISI_QUOTA_MAX}`),
  kisiVipCount: z.number().int().min(0).max(20),
  kisiFreeCount: z.number().int().min(0).max(20),
});

/** Admin: ubah kuota & jatah kisi-kisi. Kuota naik → pendaftar aktif berikutnya otomatis ikut dapat. */
export async function setKisiConfig(actor: Actor, competitionId: string, raw: unknown) {
  const input = kisiConfigSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const before = await tx.competition.findUnique({
      where: { id: competitionId },
      select: { kisiQuota: true, kisiVipCount: true, kisiFreeCount: true },
    });
    if (!before) throw notFound("Event");
    const granted = await tx.registration.count({ where: { competitionId, kisiGrantedAt: { not: null } } });
    if (input.kisiQuota < granted) {
      throw new AppError("VALIDATION", `Kuota tidak bisa di bawah ${granted} (sudah diberikan ke ${granted} peserta).`);
    }
    await tx.competition.update({ where: { id: competitionId }, data: { ...input, updatedById: actor.id } });
    const added = await grantKisiSlots(tx, competitionId);
    await writeAudit(tx, { actor, action: "KISI.CONFIG", entityType: "competitions", entityId: competitionId, before, after: { ...input, newlyGranted: added } });
    return { ...input, granted: granted + added, newlyGranted: added };
  });
}

/** Admin: pasang berkas kisi-kisi untuk satu mapel event. */
export async function setKisiFile(actor: Actor, competitionSubjectId: string, fileKey: string | null) {
  return db.$transaction(async (tx) => {
    const before = await tx.competitionSubject.findUnique({ where: { id: competitionSubjectId }, select: { kisiFileKey: true } });
    if (!before) throw notFound("Mapel event");
    const row = await tx.competitionSubject.update({ where: { id: competitionSubjectId }, data: { kisiFileKey: fileKey } });
    await writeAudit(tx, { actor, action: "KISI.FILE", entityType: "competition_subjects", entityId: competitionSubjectId, before, after: { kisiFileKey: fileKey } });
    return row;
  });
}

/** Admin: ringkasan kisi-kisi satu event — kuota, penerima, dan status berkas per mapel. */
export async function kisiAdminOverview(competitionId: string) {
  const [info, subjects, byType] = await Promise.all([
    kisiQuotaInfo(competitionId),
    db.competitionSubject.findMany({
      where: { competitionId },
      orderBy: [{ subject: { educationLevel: { sortOrder: "asc" } } }, { windowStartAt: "asc" }],
      select: {
        id: true,
        kisiFileKey: true,
        subject: { select: { name: true, educationLevel: { select: { name: true } } } },
        _count: { select: { kisiClaims: true, registrationSubjects: true } },
      },
    }),
    db.registration.groupBy({ by: ["registrationType"], where: { competitionId, kisiGrantedAt: { not: null } }, _count: { _all: true } }),
  ]);
  return {
    ...info,
    min: KISI_QUOTA_MIN,
    max: KISI_QUOTA_MAX,
    grantedVip: byType.find((r) => r.registrationType === "VIP")?._count._all ?? 0,
    grantedFree: byType.find((r) => r.registrationType === "FREE")?._count._all ?? 0,
    subjects: subjects.map((s) => ({
      id: s.id,
      subject: s.subject.name,
      level: s.subject.educationLevel.name,
      hasFile: !!s.kisiFileKey,
      claims: s._count.kisiClaims,
      participants: s._count.registrationSubjects,
    })),
  };
}
