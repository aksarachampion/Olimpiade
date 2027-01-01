import "server-only";
import { head } from "@/server/lib/blob";
import { z } from "zod";
import type { Prisma, RegistrationStatus } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db, type Tx } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { isRegistrationOpen } from "@/server/modules/competitions/service";
import { notify } from "@/server/modules/notifications/service";
import { getProfile, isProfileComplete } from "@/server/modules/profile/service";
import { awardPoints } from "@/server/modules/loyalty/service";
import { SETTING_DEFAULTS } from "@/server/lib/settings";
import { freeTotal, vipTotal, type VipPricing } from "@/lib/pricing";
import { openLevelIdsFor } from "@/server/modules/master/eligibility";
import { consentMatchesEvent, hasSubjectsForCheckout, isSubjectForEducationLevel } from "@/lib/registration-flow";
import { grantKisiSlots } from "@/server/modules/kisi/service";
import {
  isVipEarlyEligible,
  nextVipOrdinal,
  VIP_EARLY_BENEFIT_LIMIT,
  VIP_INITIAL_LOYALTY_POINTS,
  isCurrentFreeEvidenceConfiguration,
} from "./policies";
import { findEventConsentAt } from "./policy-consent";
import { recordReferral, validateCodeForRegistration } from "@/server/modules/affiliate/service";
import { calculateReferralVipPrice } from "@/lib/affiliate-pricing";
import { TRYOUT_LEVEL_CODE, TRYOUT_TARGET_COUNT } from "@/lib/tryout";

const MAX_EVIDENCE_SIZE = 4 * 1024 * 1024;
const ALLOWED_EVIDENCE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

async function getIntegerSetting(tx: Tx, key: string, fallback: number) {
  const setting = await tx.setting.findUnique({ where: { key }, select: { value: true } });
  const value = setting?.value;
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : fallback;
}

async function validateEvidenceKeys(
  userId: string,
  competitionId: string,
  requirements: z.infer<typeof requirementInput>[],
) {
  const supplied = new Set<string>();
  for (const requirement of requirements) {
    for (const fileKey of requirement.fileKeys) {
      const prefix = `registration-evidence/${userId}/${competitionId}/${requirement.freeRequirementId}/`;
      if (!fileKey.startsWith(prefix) || supplied.has(fileKey)) {
        throw new AppError("VALIDATION", "Referensi bukti tidak valid atau sudah dipakai.");
      }
      supplied.add(fileKey);
      let metadata;
      try {
        metadata = await head(fileKey);
      } catch {
        throw new AppError("VALIDATION", "File bukti tidak ditemukan di penyimpanan privat.");
      }
      if (metadata.pathname !== fileKey || metadata.size < 1 || metadata.size > MAX_EVIDENCE_SIZE || !ALLOWED_EVIDENCE_TYPES.has(metadata.contentType)) {
        throw new AppError("VALIDATION", "File bukti tidak memenuhi format atau ukuran yang diizinkan.");
      }
    }
  }
}

/**
 * FC-04 Pendaftaran event.
 *
 * Alur status:
 *   VIP  : AWAITING_PAYMENT → ACTIVE (lunas)        | → CANCELLED
 *   FREE : PENDING_REVIEW   → ACTIVE / REJECTED     | REJECTED → PENDING_REVIEW (kirim ulang)
 *   FREE + mode AUTO_APPROVE: langsung ACTIVE
 */

const requirementInput = z
  .object({
    freeRequirementId: z.string().uuid(),
    valueText: z.string().trim().max(1000).optional(),
    fileKey: z.string().max(300).optional(),
    fileKeys: z.array(z.string().max(300)).max(10).default([]),
  })
  // Satukan fileKey lama & fileKeys baru → fileKeys selalu berisi semua bukti.
  .transform((r) => {
    const fileKeys = [...new Set(r.fileKeys.length ? r.fileKeys : r.fileKey ? [r.fileKey] : [])];
    return { ...r, fileKeys, fileKey: fileKeys[0] };
  });

export const registerSchema = z.object({
  competitionId: z.string().uuid(),
  registrationType: z.enum(["FREE", "VIP"]),
  competitionSubjectIds: z.array(z.string().uuid()).refine(hasSubjectsForCheckout, "Pilih minimal satu mata pelajaran"),
  agreeTerms: z.literal(true, { error: "Setujui syarat & ketentuan" }),
  requirements: z.array(requirementInput).default([]),
  referralCode: z.string().trim().min(5).max(32).optional(),
  /** Try Out: empat kampus & jurusan impian, urut prioritas. */
  tryoutTargets: z
    .array(z.object({ university: z.string().trim().min(2, "Isi nama universitas/kampus").max(150), major: z.string().trim().min(2, "Isi nama jurusan").max(150) }))
    .max(TRYOUT_TARGET_COUNT)
    .optional(),
});

export async function register(actor: Actor, raw: unknown, policyReadSessionId?: string, consentCompetitionId?: string) {
  const input = registerSchema.parse(raw);
  // Tanda terima di cookie hanya dipakai bila terikat ke event ini; bila tidak, persetujuan permanen
  // sebelumnya (user + event + versi dokumen) tetap diterima di dalam transaksi.
  const receiptId = policyReadSessionId && consentMatchesEvent(consentCompetitionId, input.competitionId) ? policyReadSessionId : null;
  let subjectIds = [...new Set(input.competitionSubjectIds)];
  const requestedVip = input.registrationType === "VIP";

  if (!requestedVip && input.referralCode) throw new AppError("VALIDATION", "Kode Sobat Aksara hanya berlaku untuk pendaftaran VIP.");

  if (requestedVip && input.requirements.length > 0) {
    throw new AppError("VALIDATION", "Pendaftaran VIP tidak memerlukan bukti promosi.");
  }

  if (input.registrationType === "FREE") {
    const reqIds = input.requirements.map((item) => item.freeRequirementId);
    if (new Set(reqIds).size !== reqIds.length) throw new AppError("VALIDATION", "Syarat bukti tidak boleh dikirim ganda.");
    const validRequirements = await db.freeRequirement.findMany({
      where: { id: { in: reqIds }, competitionId: input.competitionId, isActive: true, isRequired: true, inputType: "FILE_UPLOAD" },
      select: { id: true },
    });
    if (validRequirements.length !== reqIds.length) throw new AppError("VALIDATION", "Terdapat referensi syarat yang tidak tersedia untuk event ini.");
    await validateEvidenceKeys(actor.id, input.competitionId, input.requirements);
  }

  const profile = await getProfile(actor.id);
  if (!isProfileComplete(profile)) throw invalidState("Lengkapi profil terlebih dahulu.");

  return db.$transaction(async (tx) => {
    const now = new Date();
    const policySetting = await tx.setting.findUnique({ where: { key: "privacy.policy_version" }, select: { value: true } });
    const policyVersion = typeof policySetting?.value === "string" ? policySetting.value : SETTING_DEFAULTS["privacy.policy_version"];
    const policyReceipt = receiptId
      ? await tx.policyReadSession.updateMany({
          where: { id: receiptId, userId: actor.id, documentVersion: policyVersion, consentedAt: { not: null }, consumedAt: null, expiresAt: { gt: now } },
          data: { consumedAt: now },
        })
      : { count: 0 };
    if (!policyReceipt.count && !(await findEventConsentAt(actor.id, input.competitionId, policyVersion, tx))) {
      throw new AppError("VALIDATION", "Persetujuan buku panduan untuk event ini belum tercatat. Buka buku panduan dari halaman Event lalu setujui kebijakan.");
    }

    const c = await tx.competition.findUnique({
      where: { id: input.competitionId },
      include: {
        subjects: { include: { subject: true } },
        freeRequirements: { where: { isActive: true, isRequired: true }, orderBy: { sortOrder: "asc" } },
      },
    });
    if (!c) throw notFound("Event");
    if (!isRegistrationOpen(c)) throw new AppError("WINDOW_CLOSED", "Pendaftaran event ini sedang tidak dibuka.");

    const isVip = input.registrationType === "VIP";
    const isTryout = c.eventType === "TRY_OUT";
    if (isTryout) {
      const level = await tx.educationLevel.findUnique({ where: { id: profile!.educationLevelId! }, select: { code: true } });
      if (level?.code !== TRYOUT_LEVEL_CODE) throw new AppError("VALIDATION", "Try Out hanya untuk peserta jenjang SMA/sederajat.");
      if (input.tryoutTargets?.length !== TRYOUT_TARGET_COUNT) throw new AppError("VALIDATION", `Isi ${TRYOUT_TARGET_COUNT} kampus dan jurusan impian.`);
      // Peserta Try Out selalu mengikuti seluruh subtes.
      subjectIds = c.subjects.map((s) => s.id);
    }
    // Event IRT: benefit VIP hanya untuk yang mendaftar sebelum event dimulai.
    if (isVip && c.scoringMethod === "IRT_2PL" && c.eventStartAt && now >= c.eventStartAt) {
      throw new AppError("WINDOW_CLOSED", "Pendaftaran VIP ditutup saat event dimulai.");
    }
    if (isVip && !c.vipRegistrationEnabled) throw invalidState("Jalur VIP tidak tersedia untuk event ini.");
    if (!isVip && !c.freeRegistrationEnabled) throw invalidState("Jalur Gratis tidak tersedia untuk event ini.");
    if (!isVip && !isCurrentFreeEvidenceConfiguration(c.freeRequirements)) {
      throw invalidState("Persyaratan Gratis event belum dikonfigurasi sesuai aturan terbaru.");
    }

    const max = isVip ? c.maxSubjectsVip : c.maxSubjectsFree;
    if (subjectIds.length > max) throw new AppError("VALIDATION", `Maksimal ${max} mata pelajaran.`);

    // Mapel harus milik event ini & sesuai jenjang peserta (DV-09), termasuk jenjang tambahan yang mengizinkan jenjangnya.
    const byId = new Map(c.subjects.map((s) => [s.id, s]));
    const openLevelIds = await openLevelIdsFor(profile!.educationLevelId!, tx);
    for (const id of subjectIds) {
      const cs = byId.get(id);
      if (!cs || !cs.subject.isActive) throw new AppError("VALIDATION", "Mata pelajaran tidak tersedia di event ini.");
      if (!isSubjectForEducationLevel(cs.subject.educationLevelId, profile!.educationLevelId!, openLevelIds)) {
        throw new AppError("VALIDATION", `${cs.subject.name} tidak sesuai jenjang di profilmu.`);
      }
    }

    // Syarat jalur Gratis wajib lengkap.
    if (!isVip) {
      const given = new Map(input.requirements.map((r) => [r.freeRequirementId, r]));
      for (const req of c.freeRequirements) {
        const g = given.get(req.id);
        const filled = g && (req.inputType === "FILE_UPLOAD" ? g.fileKeys.length >= req.minFiles : !!g.valueText) && (req.sortOrder !== 1 || Boolean(g.valueText?.trim()));
        if (req.isRequired && !filled) {
          const need = req.inputType === "FILE_UPLOAD" && req.minFiles > 1 ? ` (minimal ${req.minFiles} bukti)` : "";
          throw new AppError("VALIDATION", `Syarat "${req.title}" belum dipenuhi${need}.`);
        }
      }
    }

    const existing = await tx.registration.findUnique({
      where: { userId_competitionId: { userId: actor.id, competitionId: c.id } },
    });
    if (existing && existing.status !== "CANCELLED") {
      // Pindah jalur (VIP ↔ Gratis) boleh selama belum ada uang masuk/diperiksa dan pendaftaran belum aktif.
      const switching = existing.registrationType !== input.registrationType && (existing.status === "AWAITING_PAYMENT" || existing.status === "PENDING_REVIEW" || existing.status === "REJECTED");
      const moneyInFlight = switching
        ? await tx.payment.count({ where: { registrationId: existing.id, OR: [{ status: { in: ["PAID", "PENDING_VERIFICATION"] } }, { expiryCase: { status: "AWAITING_REVIEW" } }] } })
        : 0;
      if (!switching) throw new AppError("CONFLICT", "Kamu sudah terdaftar di event ini.");
      if (moneyInFlight > 0) throw new AppError("CONFLICT", "Jalur tidak bisa diganti karena pembayaranmu sedang diperiksa atau sudah lunas.");
    }

    // FREE evidence always waits for a human review, regardless of legacy event settings.
    const status: RegistrationStatus = isVip ? "AWAITING_PAYMENT" : "PENDING_REVIEW";

    const originalVipAmount = isVip ? vipPriceOf(c, subjectIds.length) : BigInt(0);
    const referralCode = isVip && input.referralCode
      ? await validateCodeForRegistration(tx, actor.id, c.id, input.referralCode)
      : null;
    // Diskon hanya mengurangi harga paket dasar VIP; biaya mapel tambahan tetap utuh.
    const discountedVipPrice = referralCode
      ? calculateReferralVipPrice(c.vipPrice, originalVipAmount > c.vipPrice ? originalVipAmount - c.vipPrice : BigInt(0), referralCode.program.referralDiscount)
      : null;
    const referralDiscount = discountedVipPrice?.discountAmount ?? BigInt(0);
    const finalPrice = isVip ? discountedVipPrice?.finalAmount ?? originalVipAmount : isTryout ? BigInt(0) : BigInt(freeTotal(subjectIds.length, 5, Number(c.vipExtraSubjectPrice)));

    const data = {
      registrationType: input.registrationType,
      status,
      educationLevelId: profile!.educationLevelId!,
      schoolNameSnapshot: profile!.schoolName,
      fullNameSnapshot: profile!.fullName,
      // VIP: harga dasar + mapel tambahan (mis. Rp30.000 termasuk 5 mapel, +Rp10.000/mapel).
      priceAmount: finalPrice,
      ...(isTryout ? { tryoutTargets: input.tryoutTargets } : {}),
      submittedAt: now,
      activatedAt: null,
      subjectsLockedAt: null,
      reviewNote: null,
      reviewedById: null,
    } satisfies Prisma.RegistrationUncheckedUpdateInput;

    // Pendaftaran yang pernah dibatalkan dipakai ulang (UQ-08: satu per peserta per event).
    let reg;
    if (existing) {
      await closeOpenPayments(tx, existing.id, "Pendaftaran dibuat ulang");
      await tx.registrationSubject.deleteMany({ where: { registrationId: existing.id } });
      reg = await tx.registration.update({ where: { id: existing.id }, data });
    } else {
      reg = await tx.registration.create({ data: { ...data, userId: actor.id, competitionId: c.id } });
    }

    if (referralCode) {
      await recordReferral(tx, {
        registrationId: reg.id,
        buyerUserId: actor.id,
        codeId: referralCode.id,
        affiliateId: referralCode.affiliateId,
        originalAmount: originalVipAmount,
        discountAmount: referralDiscount,
        finalAmount: finalPrice,
      });
    } else {
      await tx.affiliateReferral.updateMany({ where: { registrationId: reg.id, status: { not: "VALID" } }, data: { status: "CANCELLED" } });
    }

    await tx.registrationSubject.createMany({
      data: subjectIds.map((competitionSubjectId) => ({ registrationId: reg.id, competitionSubjectId })),
    });
    if (!isVip && input.requirements.length) {
      for (const requirement of input.requirements) {
        const previousSubmission = await tx.registrationRequirementSubmission.findUnique({
          where: { registrationId_freeRequirementId: { registrationId: reg.id, freeRequirementId: requirement.freeRequirementId } },
          select: { status: true },
        });
        const status = "SUBMITTED" as const;
        const submission = await tx.registrationRequirementSubmission.upsert({
          where: { registrationId_freeRequirementId: { registrationId: reg.id, freeRequirementId: requirement.freeRequirementId } },
          create: { ...requirement, registrationId: reg.id, status },
          update: {
            ...requirement,
            status,
            reviewedById: null,
            reviewedAt: null,
            reviewNote: null,
          },
        });
        await tx.registrationEvidenceHistory.create({
          data: {
            submissionId: submission.id,
            actorUserId: actor.id,
            action: previousSubmission ? "RESUBMITTED" : "SUBMITTED",
            previousStatus: previousSubmission?.status ?? null,
            status,
            fileKeys: requirement.fileKeys,
          },
        });
      }
    }

    await writeAudit(tx, { actor, action: "REGISTRATION.SUBMIT", entityType: "registrations", entityId: reg.id, after: { status, type: input.registrationType, subjects: subjectIds } });
    await notify(
      tx,
      actor.id,
      "REGISTRATION_SUBMITTED",
      isVip
        ? `Selesaikan pembayaran VIP untuk ${c.name} agar pendaftaranmu aktif.`
        : data.priceAmount > BigInt(0)
          ? `Syarat pendaftaran Gratis ${c.name} sedang diperiksa. Selesaikan juga pembayaran mapel tambahan agar pendaftaran aktif.`
          : `Syarat pendaftaran Gratis ${c.name} sedang diperiksa panitia.`,
      // Ada tagihan (VIP / mapel tambahan): arahkan ke halaman Pembayaran, bukan Kompetisi Saya.
      isVip || data.priceAmount > BigInt(0) ? { linkUrl: "/pembayaran" } : {},
    );
    return reg;
  });
}

type PricedCompetition = { vipPrice: bigint; vipIncludedSubjects: number; vipExtraSubjectPrice: bigint; maxSubjectsFree?: number };

/**
 * Aturan harga sebuah event dalam bentuk yang dipakai `@/lib/pricing`.
 * VIP : Rp30.000 termasuk 5 mapel, +Rp10.000/mapel tambahan.
 * FREE: Rp0 termasuk lima mapel pertama, +Rp10.000/mapel tambahan.
 */
export function pricingOf(c: PricedCompetition, type: "VIP" | "FREE" = "VIP"): VipPricing {
  return type === "VIP"
    ? { vipPrice: Number(c.vipPrice), vipIncludedSubjects: c.vipIncludedSubjects, vipExtraSubjectPrice: Number(c.vipExtraSubjectPrice) }
    : { vipPrice: 0, vipIncludedSubjects: 5, vipExtraSubjectPrice: Number(c.vipExtraSubjectPrice) };
}

/** Total harga VIP untuk sejumlah mapel, dihitung di server (tidak percaya angka dari klien). */
export function vipPriceOf(c: PricedCompetition, subjectCount: number): bigint {
  return BigInt(vipTotal(subjectCount, pricingOf(c)));
}

/** Dipanggil saat pembayaran lunas / syarat disetujui. Wajib di dalam transaksi. */
export async function activateRegistration(tx: Tx, registrationId: string, now = new Date()) {
  const res = await tx.registration.updateMany({
    // Hanya pasangan jenis/status yang sah: VIP menunggu bayar, Gratis menunggu tinjauan.
    where: {
      id: registrationId,
      OR: [
        { registrationType: "VIP", status: "AWAITING_PAYMENT" },
        { registrationType: "FREE", status: "PENDING_REVIEW" },
      ],
    },
    data: { status: "ACTIVE", activatedAt: now, subjectsLockedAt: now },
  });
  if (res.count !== 1) return false;

  const registration = await tx.registration.findUniqueOrThrow({
    where: { id: registrationId },
    select: { id: true, userId: true, competitionId: true, registrationType: true, competition: { select: { vipMaterialFileKey: true, eventType: true } } },
  });
  if (registration.registrationType === "VIP") {
    await awardPoints(tx, {
      userId: registration.userId,
      delta: VIP_INITIAL_LOYALTY_POINTS,
      sourceType: "VIP_REGISTRATION",
      sourceRef: registration.id,
      reason: "Pendaftaran VIP berhasil diaktifkan.",
      idempotencyKey: `vip-initial:${registration.id}`,
    });

    // Serialize all successful VIP activations so each registration receives
    // a unique, database-ordered ordinal even when payments settle concurrently.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(781204, 300)`;
    const existingAccountBenefit = await tx.vipEarlyBenefit.findFirst({
      where: { userId: registration.userId },
      orderBy: { ordinal: "asc" },
    });
    if (!existingAccountBenefit) {
      const [latestAllocation, configuredLimit] = await Promise.all([
        tx.vipEarlyBenefit.aggregate({ _max: { ordinal: true } }),
        getIntegerSetting(tx, "vip.early_benefit_limit", VIP_EARLY_BENEFIT_LIMIT),
      ]);
      const ordinal = nextVipOrdinal(latestAllocation._max.ordinal);
      const eligible = isVipEarlyEligible(ordinal, Math.min(configuredLimit, VIP_EARLY_BENEFIT_LIMIT));
      const materialRef = eligible ? registration.competition.vipMaterialFileKey : null;
      const benefit = await tx.vipEarlyBenefit.create({
        data: {
          userId: registration.userId,
          registrationId: registration.id,
          ordinal,
          eligible,
          accessStatus: !eligible ? "NOT_ELIGIBLE" : materialRef ? "GRANTED" : "WAITING_MATERIAL",
          materialRef,
          grantedAt: eligible && materialRef ? now : null,
        },
      });
      await writeAudit(tx, {
        actor: null,
        action: "VIP.EARLY_BENEFIT_ALLOCATE",
        entityType: "vip_early_benefits",
        entityId: benefit.id,
        after: { registrationId: registration.id, ordinal, eligible },
      });
    }
  }

  // Sub-event kisi-kisi (VIP & Gratis): pendaftar aktif terawal dapat jatah selama kuota ada.
  if (registration.competition.eventType !== "TRY_OUT") await grantKisiSlots(tx, registration.competitionId);
  return true;
}

/** Aktifkan FREE hanya setelah seluruh bukti disetujui dan biaya mapel tambahan (jika ada) lunas. */
export async function activateFreeRegistrationIfReady(tx: Tx, registrationId: string, now = new Date()) {
  const registration = await tx.registration.findUnique({
    where: { id: registrationId },
    include: { competition: { include: { freeRequirements: { where: { isActive: true, isRequired: true }, orderBy: { sortOrder: "asc" } } } } },
  });
  if (!registration || registration.registrationType !== "FREE" || registration.status !== "PENDING_REVIEW") return false;
  const required = registration.competition.freeRequirements;
  if (!required.length) return false;
  const submissions = await tx.registrationRequirementSubmission.findMany({ where: { registrationId, freeRequirementId: { in: required.map((item) => item.id) } } });
  const byId = new Map(submissions.map((item) => [item.freeRequirementId, item]));
  const evidenceComplete = required.every((requirement) => {
    const submission = byId.get(requirement.id);
    if (!submission || submission.status !== "APPROVED") return false;
    const fileCount = submission.fileKeys.length || (submission.fileKey ? 1 : 0);
    const validInput = requirement.inputType === "FILE_UPLOAD" ? fileCount >= requirement.minFiles : Boolean(submission.valueText?.trim());
    return validInput && (requirement.sortOrder !== 1 || Boolean(submission.valueText?.trim()));
  });
  if (!evidenceComplete) return false;
  if (registration.priceAmount > BigInt(0)) {
    const paid = await tx.payment.findFirst({ where: { registrationId, purpose: "REGISTRATION", status: "PAID", amount: registration.priceAmount }, select: { id: true } });
    if (!paid) return false;
  }
  return activateRegistration(tx, registrationId, now);
}

export const reviewSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("APPROVE"), note: z.string().trim().max(500).optional() }),
  z.object({ decision: z.literal("REJECT"), note: z.string().trim().min(5, "Alasan penolakan minimal 5 karakter").max(500) }),
]);

export const evidenceReviewSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("APPROVE"), note: z.string().trim().max(500).optional() }),
  z.object({ decision: z.literal("REJECT"), note: z.string().trim().min(5).max(500) }),
]);

/** Review one FREE evidence item; activate only after every required item is approved. */
export async function reviewFreeEvidence(actor: Actor, submissionId: string, raw: unknown) {
  const input = evidenceReviewSchema.parse(raw);
  return db.$transaction(async (tx) => {
    // Kunci pendaftaran pemilik bukti: persetujuan bersamaan harus melihat status satu sama lain,
    // kalau tidak, bukti terakhir disetujui tapi pendaftaran tidak pernah aktif.
    await tx.$executeRaw`SELECT 1 FROM registrations WHERE id = (SELECT registration_id FROM registration_requirement_submissions WHERE id = ${submissionId}::uuid) FOR UPDATE`;
    const submission = await tx.registrationRequirementSubmission.findUnique({
      where: { id: submissionId },
      include: {
        registration: { include: { competition: { include: { freeRequirements: { where: { isActive: true, isRequired: true } } } } } },
        freeRequirement: true,
      },
    });
    if (!submission) throw notFound("Bukti pendaftaran");
    const reg = submission.registration;
    if (reg.registrationType !== "FREE" || reg.status !== "PENDING_REVIEW") {
      throw invalidState("Bukti tidak berada dalam antrean tinjauan.");
    }
    if (submission.status !== "SUBMITTED") {
      throw invalidState("Bukti ini sudah ditinjau. Peserta harus mengirim ulang bukti yang ditolak.");
    }
    if (input.decision === "APPROVE" && submission.freeRequirement.inputType === "FILE_UPLOAD") {
      const count = submission.fileKeys.length || (submission.fileKey ? 1 : 0);
      if (count < submission.freeRequirement.minFiles) {
        throw invalidState("Jumlah file bukti belum memenuhi syarat.");
      }
      if (submission.freeRequirement.sortOrder === 1 && !submission.valueText?.trim()) throw invalidState("Username Instagram belum diisi peserta.");
    }

    const now = new Date();
    const approve = input.decision === "APPROVE";
    const updatedSubmission = await tx.registrationRequirementSubmission.update({
      where: { id: submissionId },
      data: {
        status: approve ? "APPROVED" : "REJECTED",
        reviewedById: actor.id,
        reviewedAt: now,
        reviewNote: input.note,
      },
    });
    await tx.registrationEvidenceHistory.create({
      data: {
        submissionId,
        actorUserId: actor.id,
        action: approve ? "APPROVED" : "REJECTED",
        previousStatus: submission.status,
        status: updatedSubmission.status,
        fileKeys: submission.fileKeys.length ? submission.fileKeys : submission.fileKey ? [submission.fileKey] : [],
        note: input.note,
      },
    });

    let allApproved = false;
    if (approve) {
      const states = await tx.registrationRequirementSubmission.findMany({
        where: { registrationId: reg.id, freeRequirement: { isActive: true, isRequired: true } },
        select: { freeRequirementId: true, status: true, fileKey: true, fileKeys: true, valueText: true, freeRequirement: { select: { inputType: true, minFiles: true, sortOrder: true } } },
      });
      const approvedById = new Map(states.map((item) => [item.freeRequirementId, item]));
      allApproved = reg.competition.freeRequirements.every((requirement) => {
        const item = approvedById.get(requirement.id);
        if (!item || item.status !== "APPROVED") return false;
        if (item.freeRequirement.inputType !== "FILE_UPLOAD") return Boolean(item.valueText?.trim());
        const count = item.fileKeys.length || (item.fileKey ? 1 : 0);
        return count >= requirement.minFiles && (requirement.sortOrder !== 1 || Boolean(item.valueText?.trim()));
      });
      if (allApproved) await activateFreeRegistrationIfReady(tx, reg.id, now);
    }

    const activeRegistration = approve && allApproved
      ? await tx.registration.findUnique({ where: { id: reg.id }, select: { status: true } })
      : null;
    const nextStatus = approve ? (activeRegistration?.status === "ACTIVE" ? "ACTIVE" : reg.status) : "REJECTED";
    const updatedRegistration = await tx.registration.update({
      where: { id: reg.id },
      data: {
        ...(nextStatus === "REJECTED" ? { status: "REJECTED" as const } : {}),
        ...(activeRegistration?.status === "ACTIVE" ? { reviewedById: actor.id, reviewNote: input.note } : {}),
      },
    });
    await writeAudit(tx, {
      actor,
      action: approve ? "REGISTRATION_EVIDENCE.APPROVE" : "REGISTRATION_EVIDENCE.REJECT",
      entityType: "registration_requirement_submissions",
      entityId: submissionId,
      before: { status: submission.status },
      after: { status: updatedSubmission.status, registrationStatus: updatedRegistration.status },
      reason: input.note,
    });

    if (nextStatus === "ACTIVE" || nextStatus === "REJECTED") {
      await notify(
        tx,
        reg.userId,
        nextStatus === "ACTIVE" ? "REGISTRATION_ACTIVE" : "REGISTRATION_REJECTED",
        nextStatus === "ACTIVE"
          ? `Seluruh bukti Gratis disetujui. Kamu resmi terdaftar di ${reg.competition.name}.`
          : `Bukti "${submission.freeRequirement.title}" ditolak: ${input.note}. Silakan unggah ulang bukti tersebut.`,
        { email: true },
      );
    }
    return { submission: updatedSubmission, registration: updatedRegistration };
  });
}

/**
 * UI-ADM-04 Review syarat jalur Gratis.
 * `approvePendingEvidence` (dipakai "Konfirmasi semua"): bukti berstatus SUBMITTED yang jumlah file-nya
 * cukup ikut disetujui dalam transaksi yang sama. Bukti yang ditolak/kurang tetap menggagalkan persetujuan.
 */
export async function reviewFreeRegistration(
  actor: Actor,
  registrationId: string,
  raw: unknown,
  opts: { approvePendingEvidence?: boolean } = {},
) {
  const input = reviewSchema.parse(raw);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM registrations WHERE id = ${registrationId}::uuid FOR UPDATE`;
    const reg = await tx.registration.findUnique({ where: { id: registrationId }, include: { competition: true } });
    if (!reg) throw notFound("Pendaftaran");
    if (reg.registrationType !== "FREE" || reg.status !== "PENDING_REVIEW") {
      throw invalidState("Pendaftaran ini tidak sedang menunggu review.");
    }
    const now = new Date();
    const approve = input.decision === "APPROVE";
    if (approve && opts.approvePendingEvidence) {
      const pending = await tx.registrationRequirementSubmission.findMany({
        where: { registrationId, status: "SUBMITTED", freeRequirement: { isActive: true, isRequired: true } },
        include: { freeRequirement: { select: { inputType: true, minFiles: true, sortOrder: true } } },
      });
      for (const submission of pending) {
        const files = submission.fileKeys.length ? submission.fileKeys : submission.fileKey ? [submission.fileKey] : [];
        const enough = (submission.freeRequirement.inputType === "FILE_UPLOAD"
          ? files.length >= submission.freeRequirement.minFiles
          : Boolean(submission.valueText?.trim())) && (submission.freeRequirement.sortOrder !== 1 || Boolean(submission.valueText?.trim()));
        if (!enough) continue; // dibiarkan → cek kelengkapan di bawah menolak persetujuan
        await tx.registrationRequirementSubmission.update({
          where: { id: submission.id },
          data: { status: "APPROVED", reviewedById: actor.id, reviewedAt: now, reviewNote: input.note },
        });
        await tx.registrationEvidenceHistory.create({
          data: {
            submissionId: submission.id,
            actorUserId: actor.id,
            action: "APPROVED_WITH_REGISTRATION",
            previousStatus: submission.status,
            status: "APPROVED",
            fileKeys: files,
            note: input.note,
          },
        });
      }
    }
    if (approve) {
      const required = await tx.freeRequirement.findMany({
        where: { competitionId: reg.competitionId, isActive: true, isRequired: true },
      });
      const submitted = await tx.registrationRequirementSubmission.findMany({
        where: { registrationId, freeRequirementId: { in: required.map((item) => item.id) } },
        include: { freeRequirement: true },
      });
      const byRequirement = new Map(submitted.map((item) => [item.freeRequirementId, item]));
      for (const requirement of required) {
        const item = byRequirement.get(requirement.id);
        const complete = item && item.status === "APPROVED" && (requirement.inputType === "FILE_UPLOAD"
          ? (item.fileKeys.length || (item.fileKey ? 1 : 0)) >= requirement.minFiles
          : Boolean(item.valueText?.trim())) && (requirement.sortOrder !== 1 || Boolean(item.valueText?.trim()));
        if (!complete) {
          throw invalidState(
            opts.approvePendingEvidence
              ? `Bukti "${requirement.title}" ditolak, belum dikirim, atau jumlah file-nya kurang.`
              : `Bukti untuk syarat "${requirement.title}" belum disetujui satu per satu.`,
          );
        }
      }
    }
    const activated = approve ? await activateFreeRegistrationIfReady(tx, registrationId, now) : false;
    if (!approve) {
      const pending = await tx.registrationRequirementSubmission.findMany({
        where: { registrationId, status: "SUBMITTED" },
        select: { id: true, status: true, fileKey: true, fileKeys: true },
      });
      for (const submission of pending) {
        await tx.registrationRequirementSubmission.update({
          where: { id: submission.id },
          data: { status: "REJECTED", reviewedById: actor.id, reviewedAt: now, reviewNote: input.note },
        });
        await tx.registrationEvidenceHistory.create({
          data: {
            submissionId: submission.id,
            actorUserId: actor.id,
            action: "REJECTED_WITH_REGISTRATION",
            previousStatus: submission.status,
            status: "REJECTED",
            fileKeys: submission.fileKeys.length ? submission.fileKeys : submission.fileKey ? [submission.fileKey] : [],
            note: input.note,
          },
        });
      }
    }
    const updated = await tx.registration.update({
      where: { id: registrationId },
      data: { reviewedById: actor.id, reviewNote: input.note, ...(approve ? {} : { status: "REJECTED" }) },
    });
    await writeAudit(tx, { actor, action: approve ? "REGISTRATION.APPROVE" : "REGISTRATION.REJECT", entityType: "registrations", entityId: registrationId, before: { status: reg.status }, after: { status: updated.status }, reason: input.note });
    if (activated) await notify(tx, reg.userId, "REGISTRATION_ACTIVE", `Syarat Gratis disetujui. Kamu resmi terdaftar di ${reg.competition.name}.`, { email: true });
    if (!approve) await notify(tx, reg.userId, "REGISTRATION_REJECTED", `Syarat Gratis ditolak: ${input.note}. Perbaiki syarat atau pilih jalur VIP.`, { email: true });
    return updated;
  });
}

/** Peserta mengirim ulang syarat setelah ditolak. */
export async function resubmitRequirements(actor: Actor, registrationId: string, raw: unknown) {
  const requirements = z.array(requirementInput).min(1).parse(raw);
  const registration = await db.registration.findFirst({
    where: { id: registrationId, userId: actor.id, registrationType: "FREE" },
    select: { competitionId: true },
  });
  if (!registration) throw notFound("Pendaftaran");
  const ids = requirements.map((item) => item.freeRequirementId);
  if (new Set(ids).size !== ids.length) throw new AppError("VALIDATION", "Syarat bukti tidak boleh dikirim ganda.");
  const validRequirements = await db.freeRequirement.findMany({
    where: { id: { in: ids }, competitionId: registration.competitionId, isActive: true, isRequired: true, inputType: "FILE_UPLOAD" },
    select: { id: true, title: true, minFiles: true, sortOrder: true },
  });
  if (validRequirements.length !== ids.length) throw new AppError("VALIDATION", "Terdapat referensi syarat yang tidak tersedia untuk event ini.");
  const byReq = new Map(validRequirements.map((r) => [r.id, r]));
  for (const r of requirements) {
    const req = byReq.get(r.freeRequirementId)!;
    if (r.fileKeys.length < req.minFiles) {
      throw new AppError("VALIDATION", `Syarat "${req.title}" belum dipenuhi (minimal ${req.minFiles} bukti).`);
    }
    if (req.sortOrder === 1 && !r.valueText?.trim()) throw new AppError("VALIDATION", "Username Instagram wajib diisi.");
  }
  await validateEvidenceKeys(actor.id, registration.competitionId, requirements);
  return db.$transaction(async (tx) => {
    const reg = await tx.registration.findFirst({ where: { id: registrationId, userId: actor.id } });
    if (!reg) throw notFound("Pendaftaran");
    if (reg.status !== "REJECTED") throw invalidState("Syarat hanya bisa dikirim ulang setelah ditolak.");
    for (const r of requirements) {
      const previous = await tx.registrationRequirementSubmission.findUnique({
        where: { registrationId_freeRequirementId: { registrationId, freeRequirementId: r.freeRequirementId } },
      });
      if (previous && previous.status !== "REJECTED") {
        throw invalidState("Bukti yang sudah disetujui atau belum ditolak tidak dapat diganti.");
      }
      const submission = previous
        ? await tx.registrationRequirementSubmission.update({
            where: { id: previous.id },
            data: { ...r, status: "SUBMITTED", reviewedAt: null, reviewedById: null, reviewNote: null },
          })
        : await tx.registrationRequirementSubmission.create({ data: { ...r, registrationId, status: "SUBMITTED" } });
      await tx.registrationEvidenceHistory.create({
        data: {
          submissionId: submission.id,
          actorUserId: actor.id,
          action: previous ? "RESUBMITTED" : "SUBMITTED",
          previousStatus: previous?.status ?? null,
          status: submission.status,
          fileKeys: r.fileKeys,
        },
      });
    }
    // Semua bukti yang ditolak wajib diganti; kalau tidak, bukti itu tersangkut REJECTED selamanya.
    const stillRejected = await tx.registrationRequirementSubmission.count({
      where: { registrationId, status: "REJECTED", freeRequirement: { isActive: true, isRequired: true } },
    });
    if (stillRejected) throw new AppError("VALIDATION", `Masih ada ${stillRejected} bukti ditolak yang belum diunggah ulang.`);
    const updated = await tx.registration.update({ where: { id: registrationId }, data: { status: "PENDING_REVIEW", submittedAt: new Date() } });
    await writeAudit(tx, { actor, action: "REGISTRATION.EVIDENCE_RESUBMIT", entityType: "registrations", entityId: registrationId, before: { status: reg.status }, after: { status: updated.status } });
    return updated;
  });
}

/**
 * Tutup semua tagihan yang belum final saat pendaftaran dibatalkan/dipakai ulang, supaya tagihan lama
 * tidak bisa mengaktifkan pendaftaran baru. Bukti yang sedang diverifikasi panitia tidak boleh
 * dibatalkan diam-diam (dana mungkin sudah masuk) → tolak.
 */
async function closeOpenPayments(tx: Tx, registrationId: string, reason: string) {
  const reviewing = await tx.payment.findFirst({ where: { registrationId, status: "PENDING_VERIFICATION" }, select: { id: true } });
  if (reviewing) throw invalidState("Bukti pembayaranmu sedang diverifikasi panitia. Tunggu hasilnya sebelum membatalkan atau mendaftar ulang.");
  const open = await tx.payment.findMany({
    where: { registrationId, status: { in: ["PENDING", "PROCESSING", "REJECTED"] } },
    select: { id: true, status: true },
  });
  for (const p of open) {
    const res = await tx.payment.updateMany({ where: { id: p.id, status: p.status }, data: { status: "CANCELLED", failureReason: reason } });
    if (res.count) await tx.paymentStatusHistory.create({ data: { paymentId: p.id, previous: p.status, status: "CANCELLED", note: reason } });
  }
}

/** Peserta membatalkan pendaftaran yang belum aktif. */
export async function cancelRegistration(actor: Actor, registrationId: string) {
  return db.$transaction(async (tx) => {
    const reg = await tx.registration.findFirst({ where: { id: registrationId, userId: actor.id } });
    if (!reg) throw notFound("Pendaftaran");
    if (!["DRAFT", "AWAITING_PAYMENT", "PENDING_REVIEW", "REJECTED"].includes(reg.status)) {
      throw invalidState("Pendaftaran yang sudah aktif tidak bisa dibatalkan (tanpa refund).");
    }
    await closeOpenPayments(tx, registrationId, "Pendaftaran dibatalkan peserta");
    await writeAudit(tx, { actor, action: "REGISTRATION.CANCEL", entityType: "registrations", entityId: registrationId, before: { status: reg.status }, after: { status: "CANCELLED" } });
    return tx.registration.update({ where: { id: registrationId }, data: { status: "CANCELLED" } });
  });
}

/** Kompetisi Saya: pendaftaran peserta beserta mapel & sesi ujian. */
export function listMyRegistrations(userId: string) {
  return db.registration.findMany({
    where: { userId, status: { not: "CANCELLED" } },
    orderBy: { createdAt: "desc" },
    include: {
      competition: true,
      subjects: {
        include: {
          competitionSubject: { include: { subject: true } },
          examSession: { select: { id: true, status: true, startedAt: true, deadlineAt: true, submittedAt: true } },
        },
      },
      payments: { orderBy: { createdAt: "desc" }, take: 1 },
      submissions: { include: { freeRequirement: true } },
    },
  });
}

export const adminListSchema = z.object({
  competitionId: z.string().uuid().optional(),
  status: z.enum(["DRAFT", "AWAITING_PAYMENT", "PENDING_REVIEW", "ACTIVE", "REJECTED", "CANCELLED"]).optional(),
  type: z.enum(["FREE", "VIP"]).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});

/** UI-ADM-04 Daftar pendaftaran (filter + pencarian + halaman). */
export async function listRegistrationsAdmin(raw: unknown) {
  const f = adminListSchema.parse(raw);
  const where: Prisma.RegistrationWhereInput = {
    ...(f.competitionId ? { competitionId: f.competitionId } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.type ? { registrationType: f.type } : {}),
    ...(f.q
      ? {
          OR: [
            { fullNameSnapshot: { contains: f.q, mode: "insensitive" } },
            { schoolNameSnapshot: { contains: f.q, mode: "insensitive" } },
            { user: { email: { contains: f.q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  const [total, rows] = await db.$transaction([
    db.registration.count({ where }),
    db.registration.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
      include: {
        user: { select: { email: true } },
        educationLevel: true,
        competition: { select: { name: true } },
        _count: { select: { subjects: true } },
      },
    }),
  ]);
  return { total, page: f.page, pageSize: f.pageSize, rows };
}
