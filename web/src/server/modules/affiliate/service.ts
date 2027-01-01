import "server-only";
import { z } from "zod";
import type { Actor } from "@/server/auth/session";
import { db, type Tx } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { calculateAffiliateEarnings } from "@/lib/affiliate-pricing";
import { buildReferralCode } from "@/lib/affiliate-code";

const DEFAULT_FEE_TIERS = [
  { minimumReferrals: 1, maximumReferrals: 50, feeAmount: BigInt(50000) },
  { minimumReferrals: 51, maximumReferrals: 250, feeAmount: BigInt(100000) },
  { minimumReferrals: 251, maximumReferrals: 500, feeAmount: BigInt(200000) },
  { minimumReferrals: 501, maximumReferrals: 750, feeAmount: BigInt(300000) },
  { minimumReferrals: 751, maximumReferrals: null, feeAmount: BigInt(350000) },
];
const DEFAULT_BONUS_TIERS = [
  { minimumReferrals: 1, maximumReferrals: 250, bonusPerReferral: BigInt(3000) },
  { minimumReferrals: 251, maximumReferrals: 500, bonusPerReferral: BigInt(4000) },
  { minimumReferrals: 501, maximumReferrals: null, bonusPerReferral: BigInt(5000) },
];

const tierSchema = z.object({ minimumReferrals: z.number().int().min(1), maximumReferrals: z.number().int().min(1).nullable(), amount: z.number().int().min(0).max(1_000_000_000) });
const configSchema = z.object({
  programId: z.string().uuid(), name: z.string().trim().min(2).max(120), referralDiscount: z.number().int().min(0).max(1_000_000),
  minimumPayoutReferrals: z.number().int().min(1).max(100_000), whatsappGroupUrl: z.union([z.literal(""), z.string().url().max(500)]),
  isActive: z.boolean(), feeTiers: z.array(tierSchema).min(1).max(20), bonusTiers: z.array(tierSchema).min(1).max(20),
});

function checkTiers(tiers: Array<{ minimumReferrals: number; maximumReferrals: number | null }>, label: string) {
  const sorted = [...tiers].sort((a, b) => a.minimumReferrals - b.minimumReferrals);
  if (sorted[0].minimumReferrals !== 1) throw new AppError("VALIDATION", `${label} harus dimulai dari referral ke-1.`);
  for (let i = 0; i < sorted.length; i++) {
    const tier = sorted[i];
    if (tier.maximumReferrals !== null && tier.maximumReferrals < tier.minimumReferrals) throw new AppError("VALIDATION", `Rentang ${label} tidak valid.`);
    if (i < sorted.length - 1 && (tier.maximumReferrals === null || sorted[i + 1].minimumReferrals !== tier.maximumReferrals + 1)) {
      throw new AppError("VALIDATION", `Rentang ${label} harus berurutan tanpa celah atau tumpang tindih.`);
    }
    if (i === sorted.length - 1 && tier.maximumReferrals !== null) throw new AppError("VALIDATION", `Tier ${label} terakhir harus memakai batas atas kosong.`);
  }
  return sorted;
}

function normalizeCode(value: string) {
  const normalized = value.trim().toUpperCase();
  if (!/^[A-Z0-9]{5,32}$/.test(normalized)) throw new AppError("VALIDATION", "Kode harus 5-32 karakter, hanya huruf dan angka.");
  return normalized;
}

function calculateEarnings(count: number, feeTiers: Array<{ minimumReferrals: number; maximumReferrals: number | null; feeAmount: bigint }>, bonusTiers: Array<{ minimumReferrals: number; maximumReferrals: number | null; bonusPerReferral: bigint }>) {
  const calculated = calculateAffiliateEarnings(count,
    feeTiers.map((tier) => ({ minimumReferrals: tier.minimumReferrals, maximumReferrals: tier.maximumReferrals, amount: tier.feeAmount.toString() })),
    bonusTiers.map((tier) => ({ minimumReferrals: tier.minimumReferrals, maximumReferrals: tier.maximumReferrals, amount: tier.bonusPerReferral.toString() })),
  );
  return { feeAmount: BigInt(calculated.feeAmount), bonusPerReferral: BigInt(calculated.bonusPerReferral), bonusAmount: BigInt(calculated.bonusAmount), totalAmount: BigInt(calculated.totalAmount) };
}

async function createSnapshot(tx: Tx, affiliateId: string) {
  const affiliate = await tx.affiliate.findUnique({
    where: { id: affiliateId },
    include: {
      program: {
        include: {
          feeTiers: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
          bonusTiers: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
        },
      },
    },
  });
  if (!affiliate) throw notFound("Affiliate");
  const validReferralCount = await tx.affiliateReferral.count({ where: { affiliateId, status: "VALID" } });
  const earned = calculateEarnings(validReferralCount, affiliate.program.feeTiers, affiliate.program.bonusTiers);
  return tx.affiliateEarningSnapshot.create({ data: { affiliateId, validReferralCount, ...earned, configVersion: affiliate.program.configVersion } });
}

async function vipRegistration(tx: Tx, userId: string, competitionId: string) {
  return tx.registration.findFirst({ where: { userId, competitionId, registrationType: "VIP", status: "ACTIVE" }, select: { id: true } });
}

export async function createProgram(actor: Actor, competitionId: string) {
  return db.$transaction(async (tx) => {
    const competition = await tx.competition.findUnique({ where: { id: competitionId }, select: { id: true, name: true } });
    if (!competition) throw notFound("Event");
    const existing = await tx.affiliateProgram.findUnique({ where: { competitionId } });
    if (existing) return existing;
    const program = await tx.affiliateProgram.create({ data: {
      competitionId, name: `Sobat Aksara ${competition.name}`,
      feeTiers: { create: DEFAULT_FEE_TIERS.map((tier, sortOrder) => ({ ...tier, sortOrder })) },
      bonusTiers: { create: DEFAULT_BONUS_TIERS.map((tier, sortOrder) => ({ ...tier, sortOrder })) },
    }, include: { feeTiers: true, bonusTiers: true } });
    const snapshot = { name: program.name, referralDiscount: Number(program.referralDiscount), minimumPayoutReferrals: program.minimumPayoutReferrals, whatsappGroupUrl: null, isActive: false, feeTiers: DEFAULT_FEE_TIERS.map((t) => ({ ...t, feeAmount: Number(t.feeAmount) })), bonusTiers: DEFAULT_BONUS_TIERS.map((t) => ({ ...t, bonusPerReferral: Number(t.bonusPerReferral) })) };
    await tx.affiliateConfigHistory.create({ data: { programId: program.id, actorUserId: actor.id, version: program.configVersion, snapshot } });
    await writeAudit(tx, { actor, action: "AFFILIATE.PROGRAM_CREATE", entityType: "affiliate_programs", entityId: program.id, after: snapshot });
    return program;
  });
}

export async function validateReferralCode(userId: string, competitionId: string, rawCode: string) {
  const normalizedCode = normalizeCode(rawCode);
  const match = await db.affiliateCode.findFirst({
    where: { normalizedCode, isConfirmed: true, isActive: true, program: { competitionId, isActive: true }, affiliate: { status: "ACTIVE", userId: { not: userId } } },
    include: { program: { select: { referralDiscount: true } } },
  });
  if (!match) throw new AppError("VALIDATION", "Kode referral tidak aktif atau bukan untuk event ini.");
  return { codeId: match.id, discountAmount: match.program.referralDiscount };
}

/** Kode referral unik di SELURUH event, jadi semua penulisan kode antre di kunci yang sama. */
const lockCodes = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('affiliate-code', 770815))`;

const codeOwner = (tx: Tx, normalizedCode: string, affiliateId: string) =>
  tx.affiliateCode.findFirst({ where: { normalizedCode, affiliateId: { not: affiliateId } }, select: { affiliate: { select: { user: { select: { name: true } } } } } });

/** Buat kode otomatis yang belum dipakai siapa pun, lalu langsung aktifkan. */
async function issueAutoCode(tx: Tx, affiliateId: string) {
  await lockCodes(tx);
  const affiliate = await tx.affiliate.findUnique({ where: { id: affiliateId }, include: { user: { include: { profile: true } }, program: { include: { competition: true } } } });
  if (!affiliate) throw notFound("Affiliate");
  const { competition, programId } = { competition: affiliate.program.competition, programId: affiliate.programId };
  const fullName = affiliate.user.profile?.fullName ?? affiliate.user.name;
  const eventDate = competition.eventStartAt ?? competition.registrationOpenAt ?? new Date();
  let attempt = 1;
  let normalizedCode = buildReferralCode(fullName, competition.name, eventDate);
  while (await codeOwner(tx, normalizedCode, affiliateId)) normalizedCode = buildReferralCode(fullName, competition.name, eventDate, ++attempt);
  const data = { programId, code: normalizedCode, normalizedCode, isConfirmed: true, isActive: true, confirmedAt: new Date() };
  return tx.affiliateCode.upsert({ where: { affiliateId }, create: { affiliateId, ...data }, update: data });
}

export async function applyForAffiliate(actor: Actor, competitionId: string) {
  return db.$transaction(async (tx) => {
    const program = await tx.affiliateProgram.findUnique({ where: { competitionId } });
    if (!program?.isActive) throw invalidState("Program Sobat Aksara untuk event ini belum dibuka.");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${program.id}, 770815))`;
    if (!(await vipRegistration(tx, actor.id, competitionId))) throw invalidState("Program ini hanya untuk peserta VIP yang pendaftarannya sudah aktif.");
    if (await tx.affiliate.findUnique({ where: { programId_userId: { programId: program.id, userId: actor.id } } })) throw new AppError("CONFLICT", "Kamu sudah menjadi affiliate untuk event ini.");
    const existing = await tx.affiliateApplication.findUnique({ where: { programId_userId: { programId: program.id, userId: actor.id } } });
    if (existing?.status === "PENDING") throw new AppError("CONFLICT", "Pengajuan Sobat Aksara kamu sedang menunggu pemeriksaan admin.");
    const app = await tx.affiliateApplication.upsert({
      where: { programId_userId: { programId: program.id, userId: actor.id } },
      create: { programId: program.id, userId: actor.id },
      update: { status: "PENDING", submittedAt: new Date(), reviewedAt: null, reviewedById: null, reviewNote: null },
    });
    await writeAudit(tx, { actor, action: "AFFILIATE.APPLY", entityType: "affiliate_applications", entityId: app.id, after: { programId: program.id, status: app.status } });
    return app;
  });
}

export async function getParticipantPrograms(userId: string) {
  const programs = await db.affiliateProgram.findMany({
    where: { OR: [{ isActive: true }, { affiliates: { some: { userId } } }, { applications: { some: { userId } } }] },
    include: {
      competition: { select: { id: true, name: true, status: true, eventEndAt: true, registrationCloseAt: true } },
      feeTiers: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
      bonusTiers: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
    },
    orderBy: { competition: { registrationOpenAt: "desc" } },
  });
  const applications = await db.affiliateApplication.findMany({
    where: { userId, programId: { in: programs.map((program) => program.id) } },
    include: {
      affiliate: {
        include: {
          application: true,
          code: true,
          referrals: { include: { registration: { select: { fullNameSnapshot: true, status: true, payments: { where: { purpose: "REGISTRATION" }, select: { status: true }, orderBy: { createdAt: "desc" }, take: 1 } } } } },
          earningSnapshots: { orderBy: { createdAt: "desc" }, take: 30 },
          payouts: { orderBy: { requestedAt: "desc" }, include: { history: { orderBy: { createdAt: "asc" } } } },
        },
      },
    },
    orderBy: { submittedAt: "desc" },
  });
  const vipRegs = await db.registration.findMany({ where: { userId, registrationType: "VIP", status: "ACTIVE" }, select: { competitionId: true } });
  const vipEventIds = new Set(vipRegs.map((registration) => registration.competitionId));
  return programs.map((program) => {
    const application = applications.find((item) => item.programId === program.id) ?? null;
    const affiliate = application?.affiliate ?? null;
    const referrals = affiliate?.referrals ?? [];
    const snapshot = affiliate?.earningSnapshots[0] ?? null;
    const earningHistory = affiliate?.earningSnapshots ?? [];
    const payouts = affiliate?.payouts ?? [];
    const paidAmount = payouts.filter((p) => p.status === "PAID").reduce((sum, p) => sum + p.amount, BigInt(0));
    const reservedAmount = payouts.filter((p) => p.status === "REQUESTED" || p.status === "APPROVED").reduce((sum, p) => sum + p.amount, BigInt(0));
    const totalEarnings = snapshot?.totalAmount ?? BigInt(0);
    const unsettledBalance = totalEarnings > paidAmount + reservedAmount ? totalEarnings - paidAmount - reservedAmount : BigInt(0);
    const pendingCount = referrals.filter((r) => r.status === "WAITING_PAYMENT" || r.status === "WAITING_VERIFICATION").length;
    const eventClosed = ["REGISTRATION_CLOSED", "COMPLETED", "ARCHIVED"].includes(program.competition.status) || Boolean(program.competition.eventEndAt && program.competition.eventEndAt <= new Date());
    const minMet = (snapshot?.validReferralCount ?? 0) >= program.minimumPayoutReferrals;
    const canPayout = Boolean(affiliate && eventClosed && minMet && pendingCount === 0 && totalEarnings > paidAmount + reservedAmount);
    const safeName = (fullName: string) => {
      const bits = fullName.trim().split(/\s+/).filter(Boolean);
      return bits.length < 2 ? (bits[0] ?? "Peserta") : `${bits[0]} ${bits.slice(1).map((bit) => `${bit[0]}.`).join(" ")}`;
    };
    return {
      id: program.id,
      isActive: program.isActive,
      competition: program.competition,
      name: program.name,
      whatsappGroupUrl: program.whatsappGroupUrl,
      referralDiscount: program.referralDiscount.toString(),
      minimumPayoutReferrals: program.minimumPayoutReferrals,
      feeTiers: program.feeTiers.map((t) => ({ minimumReferrals: t.minimumReferrals, maximumReferrals: t.maximumReferrals, amount: t.feeAmount.toString() })),
      bonusTiers: program.bonusTiers.map((t) => ({ minimumReferrals: t.minimumReferrals, maximumReferrals: t.maximumReferrals, amount: t.bonusPerReferral.toString() })),
      eligibleVip: vipEventIds.has(program.competitionId),
      application: application ? { status: application.status, submittedAt: application.submittedAt, reviewNote: application.reviewNote } : null,
      affiliate: affiliate ? {
        id: affiliate.id,
        status: affiliate.status,
        joinedAt: affiliate.joinedAt,
        code: affiliate.code?.isConfirmed ? affiliate.code.code : null,
        codeConfirmed: affiliate.code?.isConfirmed ?? false,
        codeActive: Boolean(affiliate.code?.isConfirmed && affiliate.code.isActive),
        referrals: referrals.map((r) => ({ id: r.id, name: safeName(r.registration.fullNameSnapshot), status: r.status, paymentStatus: r.registration.payments[0]?.status ?? "PENDING", createdAt: r.createdAt, discountAmount: r.discountAmount.toString() })),
        validCount: snapshot?.validReferralCount ?? 0,
        pendingCount,
        feeAmount: (snapshot?.feeAmount ?? BigInt(0)).toString(),
        bonusPerReferral: (snapshot?.bonusPerReferral ?? BigInt(0)).toString(),
        bonusAmount: (snapshot?.bonusAmount ?? BigInt(0)).toString(),
        totalEarnings: totalEarnings.toString(),
        frozenBalance: (pendingCount > 0 || !eventClosed || !minMet ? unsettledBalance : BigInt(0)).toString(),
        availableBalance: (canPayout ? unsettledBalance : BigInt(0)).toString(),
        paidAmount: paidAmount.toString(),
        earningHistory: earningHistory.map((earning) => ({ id: earning.id, validReferralCount: earning.validReferralCount, feeAmount: earning.feeAmount.toString(), bonusPerReferral: earning.bonusPerReferral.toString(), bonusAmount: earning.bonusAmount.toString(), totalAmount: earning.totalAmount.toString(), createdAt: earning.createdAt })),
        payouts: payouts.map((p) => ({ id: p.id, status: p.status, amount: p.amount.toString(), requestedAt: p.requestedAt, paidAt: p.paidAt, paymentNote: p.paymentNote, history: p.history.map((entry) => ({ fromStatus: entry.fromStatus, toStatus: entry.toStatus, note: entry.note, createdAt: entry.createdAt })) })),
        canPayout,
      } : null,
    };
  });
}

export async function requestPayout(actor: Actor, affiliateId: string) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${affiliateId}, 770813))`;
    const affiliate = await tx.affiliate.findFirst({ where: { id: affiliateId, userId: actor.id }, include: { code: true, program: { include: { competition: true } }, earningSnapshots: { orderBy: { createdAt: "desc" }, take: 1 }, referrals: { select: { status: true } }, payouts: { select: { amount: true, status: true } } } });
    if (!affiliate || !affiliate.code) throw notFound("Affiliate");
    const validCount = affiliate.earningSnapshots[0]?.validReferralCount ?? 0;
    const unresolved = affiliate.referrals.some((r) => r.status === "WAITING_PAYMENT" || r.status === "WAITING_VERIFICATION");
    const eventClosed = ["REGISTRATION_CLOSED", "COMPLETED", "ARCHIVED"].includes(affiliate.program.competition.status) || Boolean(affiliate.program.competition.eventEndAt && affiliate.program.competition.eventEndAt <= new Date());
    if (validCount < affiliate.program.minimumPayoutReferrals || unresolved || !eventClosed) throw invalidState("Pencairan tersedia setelah event ditutup, minimal referral terpenuhi, dan verifikasi referral selesai.");
    if (affiliate.payouts.some((p) => p.status === "REQUESTED" || p.status === "APPROVED")) throw new AppError("CONFLICT", "Pengajuan pencairanmu masih diproses.");
    const earned = affiliate.earningSnapshots[0]?.totalAmount ?? BigInt(0);
    const paid = affiliate.payouts.filter((p) => p.status === "PAID").reduce((sum, p) => sum + p.amount, BigInt(0));
    if (earned <= paid) throw invalidState("Belum ada saldo yang siap dicairkan.");
    const payout = await tx.affiliatePayout.create({ data: { affiliateId, amount: earned - paid, history: { create: { actorUserId: actor.id, toStatus: "REQUESTED", note: "Pengajuan pencairan peserta." } } } });
    await writeAudit(tx, { actor, action: "AFFILIATE.PAYOUT_REQUEST", entityType: "affiliate_payouts", entityId: payout.id, after: { amount: payout.amount.toString() } });
    return payout;
  });
}

export async function validateCodeForRegistration(tx: Tx, userId: string, competitionId: string, rawCode: string) {
  const normalizedCode = normalizeCode(rawCode);
  const code = await tx.affiliateCode.findFirst({ where: { normalizedCode, isConfirmed: true, isActive: true, program: { competitionId, isActive: true }, affiliate: { status: "ACTIVE", userId: { not: userId } } }, include: { program: { select: { referralDiscount: true } } } });
  if (!code) throw new AppError("VALIDATION", "Kode referral tidak aktif atau bukan untuk event ini.");
  return code;
}

export async function recordReferral(tx: Tx, input: { registrationId: string; buyerUserId: string; codeId: string; affiliateId: string; originalAmount: bigint; discountAmount: bigint; finalAmount: bigint }) {
  return tx.affiliateReferral.upsert({
    where: { registrationId: input.registrationId },
    create: { ...input, status: "WAITING_PAYMENT" },
    update: { ...input, status: "WAITING_PAYMENT", validAt: null },
  });
}

export async function markReferralPendingVerification(tx: Tx, registrationId: string) {
  await tx.affiliateReferral.updateMany({ where: { registrationId, status: { in: ["WAITING_PAYMENT", "WAITING_VERIFICATION"] } }, data: { status: "WAITING_VERIFICATION" } });
}

export async function markReferralPaymentRetry(tx: Tx, registrationId: string) {
  await tx.affiliateReferral.updateMany({ where: { registrationId, status: { in: ["WAITING_PAYMENT", "WAITING_VERIFICATION"] } }, data: { status: "WAITING_PAYMENT" } });
}

/** Hanya referral yang masih menunggu yang bisa jadi VALID; keputusan batal/refund admin tidak boleh tertimpa. */
const isAwaiting = (status: string) => status === "WAITING_PAYMENT" || status === "WAITING_VERIFICATION";

export async function markReferralValid(tx: Tx, registrationId: string) {
  let referral = await tx.affiliateReferral.findUnique({ where: { registrationId } });
  if (!referral || !isAwaiting(referral.status)) return;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${referral.affiliateId}, 770813))`;
  referral = await tx.affiliateReferral.findUnique({ where: { registrationId } });
  if (!referral || !isAwaiting(referral.status)) return;
  await tx.affiliateReferral.update({ where: { id: referral.id }, data: { status: "VALID", validAt: new Date() } });
  await createSnapshot(tx, referral.affiliateId);
}

const adminActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("createProgram"), competitionId: z.string().uuid() }),
  z.object({ action: z.literal("saveProgram"), ...configSchema.shape }),
  z.object({ action: z.literal("reviewApplication"), applicationId: z.string().uuid(), decision: z.enum(["APPROVED", "REJECTED"]), note: z.string().trim().max(500).optional() }),
  z.object({ action: z.literal("autoCode"), affiliateId: z.string().uuid() }),
  z.object({ action: z.literal("saveCode"), affiliateId: z.string().uuid(), code: z.string().trim().min(5).max(32) }),
  z.object({ action: z.literal("toggleCode"), affiliateId: z.string().uuid(), isActive: z.boolean() }),
  z.object({ action: z.literal("toggleAffiliate"), affiliateId: z.string().uuid(), isActive: z.boolean() }),
  z.object({ action: z.literal("resolveReferral"), referralId: z.string().uuid(), decision: z.enum(["CANCELLED", "REVERSED"]), note: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("reviewPayout"), payoutId: z.string().uuid(), decision: z.enum(["APPROVED", "REJECTED"]), note: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("payPayout"), payoutId: z.string().uuid(), note: z.string().trim().min(3).max(500), proofKey: z.string().trim().max(500).optional() }),
]);

export async function adminAffiliateAction(actor: Actor, raw: unknown) {
  const input = adminActionSchema.parse(raw);
  if (input.action === "createProgram") return createProgram(actor, input.competitionId);
  if (input.action === "saveProgram") {
    checkTiers(input.feeTiers, "tier fee");
    checkTiers(input.bonusTiers, "tier bonus");
    const feeTiers = [...input.feeTiers].sort((a, b) => a.minimumReferrals - b.minimumReferrals);
    const bonusTiers = [...input.bonusTiers].sort((a, b) => a.minimumReferrals - b.minimumReferrals);
    return db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.programId}, 770814))`;
      const before = await tx.affiliateProgram.findUnique({ where: { id: input.programId }, include: { feeTiers: true, bonusTiers: true } });
      if (!before) throw notFound("Program affiliate");
      const version = before.configVersion + 1;
      const updated = await tx.affiliateProgram.update({ where: { id: before.id }, data: { name: input.name, referralDiscount: BigInt(input.referralDiscount), minimumPayoutReferrals: input.minimumPayoutReferrals, whatsappGroupUrl: input.whatsappGroupUrl || null, isActive: input.isActive, configVersion: version } });
      await tx.affiliateFeeTier.deleteMany({ where: { programId: before.id } });
      await tx.affiliateBonusTier.deleteMany({ where: { programId: before.id } });
      await tx.affiliateFeeTier.createMany({ data: feeTiers.map((tier, sortOrder) => ({ programId: before.id, minimumReferrals: tier.minimumReferrals, maximumReferrals: tier.maximumReferrals, feeAmount: BigInt(tier.amount), isActive: true, sortOrder })) });
      await tx.affiliateBonusTier.createMany({ data: bonusTiers.map((tier, sortOrder) => ({ programId: before.id, minimumReferrals: tier.minimumReferrals, maximumReferrals: tier.maximumReferrals, bonusPerReferral: BigInt(tier.amount), isActive: true, sortOrder })) });
      const snapshot = { name: updated.name, referralDiscount: Number(updated.referralDiscount), minimumPayoutReferrals: updated.minimumPayoutReferrals, whatsappGroupUrl: updated.whatsappGroupUrl, isActive: updated.isActive, feeTiers, bonusTiers };
      await tx.affiliateConfigHistory.create({ data: { programId: before.id, actorUserId: actor.id, version, snapshot } });
      await writeAudit(tx, { actor, action: "AFFILIATE.PROGRAM_UPDATE", entityType: "affiliate_programs", entityId: before.id, before: { configVersion: before.configVersion, isActive: before.isActive }, after: snapshot });
      return updated;
    });
  }
  if (input.action === "reviewApplication") {
    return db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.applicationId}, 770812))`;
      const app = await tx.affiliateApplication.findUnique({ where: { id: input.applicationId }, include: { program: true, user: { include: { profile: true } }, affiliate: true } });
      if (!app || app.status !== "PENDING") throw invalidState("Pengajuan sudah diproses atau tidak ditemukan.");
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${app.programId}, 770815))`;
      if (input.decision === "APPROVED" && !(await vipRegistration(tx, app.userId, app.program.competitionId))) throw invalidState("Pengajuan tidak dapat disetujui: pendaftaran VIP peserta belum aktif.");
      const changed = await tx.affiliateApplication.updateMany({ where: { id: app.id, status: "PENDING" }, data: {
        status: input.decision,
        reviewedAt: new Date(),
        reviewedById: actor.id,
        reviewNote: input.note || null,
      } });
      if (changed.count !== 1) throw invalidState("Pengajuan sudah diproses oleh admin lain.");
      const updated = await tx.affiliateApplication.findUniqueOrThrow({ where: { id: app.id } });
      if (input.decision === "APPROVED") {
        const affiliate = await tx.affiliate.upsert({ where: { programId_userId: { programId: app.programId, userId: app.userId } }, create: { programId: app.programId, userId: app.userId, applicationId: app.id }, update: { status: "ACTIVE", applicationId: app.id } });
        await issueAutoCode(tx, affiliate.id);
      }
      await writeAudit(tx, { actor, action: `AFFILIATE.APPLICATION_${input.decision}`, entityType: "affiliate_applications", entityId: app.id, after: { status: input.decision }, reason: input.note });
      return updated;
    });
  }
  if (input.action === "autoCode") {
    return db.$transaction(async (tx) => {
      await lockCodes(tx);
      const current = await tx.affiliateCode.findUnique({ where: { affiliateId: input.affiliateId } });
      if (current?.isConfirmed) throw invalidState("Affiliate ini sudah punya kode. Ubah langsung kodenya bila perlu.");
      const code = await issueAutoCode(tx, input.affiliateId);
      await writeAudit(tx, { actor, action: "AFFILIATE.CODE_AUTO_GENERATE", entityType: "affiliate_codes", entityId: code.id, after: { code: code.code } });
      return code;
    });
  }
  if (input.action === "saveCode") {
    const normalizedCode = normalizeCode(input.code);
    return db.$transaction(async (tx) => {
      await lockCodes(tx);
      const affiliate = await tx.affiliate.findUnique({ where: { id: input.affiliateId }, select: { id: true, programId: true, code: true } });
      if (!affiliate) throw notFound("Affiliate");
      const owner = await codeOwner(tx, normalizedCode, affiliate.id);
      if (owner) throw new AppError("CONFLICT", `Kode ${normalizedCode} sudah dipakai ${owner.affiliate.user.name}.`);
      const before = affiliate.code;
      // Kode yang sengaja dinonaktifkan tetap nonaktif setelah diganti.
      const data = { code: normalizedCode, normalizedCode, isConfirmed: true, isActive: before?.isConfirmed ? before.isActive : true, confirmedAt: new Date() };
      const code = await tx.affiliateCode.upsert({ where: { affiliateId: affiliate.id }, create: { affiliateId: affiliate.id, programId: affiliate.programId, ...data }, update: data });
      await writeAudit(tx, { actor, action: "AFFILIATE.CODE_SAVE", entityType: "affiliate_codes", entityId: code.id, before: { code: before?.code ?? null }, after: { code: normalizedCode } });
      return code;
    });
  }
  if (input.action === "toggleCode") {
    const code = await db.affiliateCode.findUnique({ where: { affiliateId: input.affiliateId } });
    if (!code || !code.isConfirmed && input.isActive) throw invalidState("Konfirmasi kode terlebih dahulu.");
    const updated = await db.affiliateCode.update({ where: { id: code.id }, data: { isActive: input.isActive } });
    await writeAudit(db, { actor, action: "AFFILIATE.CODE_TOGGLE", entityType: "affiliate_codes", entityId: code.id, after: { isActive: input.isActive } });
    return updated;
  }
  if (input.action === "toggleAffiliate") {
    const updated = await db.affiliate.update({ where: { id: input.affiliateId }, data: { status: input.isActive ? "ACTIVE" : "SUSPENDED" } });
    await writeAudit(db, { actor, action: "AFFILIATE.STATUS", entityType: "affiliates", entityId: updated.id, after: { status: updated.status } });
    return updated;
  }
  if (input.action === "resolveReferral") {
    return db.$transaction(async (tx) => {
      const referral = await tx.affiliateReferral.findUnique({ where: { id: input.referralId } });
      if (!referral) throw notFound("Referral");
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${referral.affiliateId}, 770813))`;
      if (referral.status === "VALID" && input.decision !== "REVERSED") throw invalidState("Referral valid yang dibatalkan pembayarannya harus dicatat sebagai reversal.");
      if (referral.status !== "VALID" && input.decision === "REVERSED") throw invalidState("Hanya referral valid yang dapat dicatat sebagai reversal.");
      if (referral.status === "CANCELLED" || referral.status === "REVERSED") throw invalidState("Referral sudah diselesaikan sebelumnya.");
      const updated = await tx.affiliateReferral.update({ where: { id: referral.id }, data: { status: input.decision } });
      if (input.decision === "REVERSED") await createSnapshot(tx, referral.affiliateId);
      await writeAudit(tx, { actor, action: `AFFILIATE.REFERRAL_${input.decision}`, entityType: "affiliate_referrals", entityId: referral.id, before: { status: referral.status }, after: { status: input.decision }, reason: input.note });
      return updated;
    });
  }
  if (input.action === "reviewPayout") {
    return db.$transaction(async (tx) => {
      const payout = await tx.affiliatePayout.findUnique({ where: { id: input.payoutId } });
      if (!payout || payout.status !== "REQUESTED") throw invalidState("Pengajuan pencairan sudah diproses.");
      const status = input.decision;
      const changed = await tx.affiliatePayout.updateMany({ where: { id: payout.id, status: "REQUESTED" }, data: { status, reviewedAt: new Date(), reviewedById: actor.id, paymentNote: input.note } });
      if (changed.count !== 1) throw invalidState("Pengajuan pencairan sudah diperbarui admin lain.");
      const updated = await tx.affiliatePayout.findUniqueOrThrow({ where: { id: payout.id } });
      await tx.affiliatePayoutHistory.create({ data: { payoutId: payout.id, actorUserId: actor.id, fromStatus: payout.status, toStatus: status, note: input.note } });
      await writeAudit(tx, { actor, action: `AFFILIATE.PAYOUT_${status}`, entityType: "affiliate_payouts", entityId: payout.id, after: { status, amount: payout.amount.toString() }, reason: input.note });
      return updated;
    });
  }
  if (input.action === "payPayout") {
    return db.$transaction(async (tx) => {
      const payout = await tx.affiliatePayout.findUnique({ where: { id: input.payoutId } });
      if (!payout || payout.status !== "APPROVED") throw invalidState("Pencairan harus disetujui sebelum dicatat dibayar.");
      const changed = await tx.affiliatePayout.updateMany({ where: { id: payout.id, status: "APPROVED" }, data: { status: "PAID", paidAt: new Date(), paymentNote: input.note, paymentProofKey: input.proofKey || null } });
      if (changed.count !== 1) throw invalidState("Status pencairan sudah berubah admin lain.");
      const updated = await tx.affiliatePayout.findUniqueOrThrow({ where: { id: payout.id } });
      await tx.affiliatePayoutHistory.create({ data: { payoutId: payout.id, actorUserId: actor.id, fromStatus: payout.status, toStatus: "PAID", note: input.note } });
      await writeAudit(tx, { actor, action: "AFFILIATE.PAYOUT_PAID", entityType: "affiliate_payouts", entityId: payout.id, after: { amount: payout.amount.toString(), proofKey: input.proofKey }, reason: input.note });
      return updated;
    });
  }
  return null;
}

export async function getAdminAffiliateData() {
  const [competitions, programs, applications, affiliates, referrals, payouts] = await Promise.all([
    db.competition.findMany({ where: { status: { not: "ARCHIVED" } }, select: { id: true, name: true, status: true }, orderBy: { createdAt: "desc" } }),
    db.affiliateProgram.findMany({ include: { competition: { select: { id: true, name: true, status: true } }, feeTiers: { orderBy: { sortOrder: "asc" } }, bonusTiers: { orderBy: { sortOrder: "asc" } } }, orderBy: { createdAt: "desc" } }),
    db.affiliateApplication.findMany({ include: { program: { include: { competition: { select: { id: true, name: true } } } }, user: { select: { id: true, email: true, profile: { select: { fullName: true, whatsappNumber: true } }, registrations: { where: { registrationType: "VIP", status: "ACTIVE" }, select: { competitionId: true } } } } }, orderBy: { submittedAt: "desc" }, take: 500 }),
    db.affiliate.findMany({ include: { program: { include: { competition: { select: { name: true, status: true, eventEndAt: true } } } }, user: { select: { email: true, profile: { select: { fullName: true } } } }, code: true, earningSnapshots: { orderBy: { createdAt: "desc" }, take: 1 }, referrals: { select: { status: true } }, payouts: { select: { amount: true, status: true } } }, orderBy: { joinedAt: "desc" }, take: 500 }),
    db.affiliateReferral.findMany({
      include: {
        affiliate: { include: { user: { select: { profile: { select: { fullName: true } } } }, program: { include: { competition: { select: { name: true } } } }, code: true } },
        code: true,
        buyer: { select: { profile: { select: { fullName: true } } } },
        registration: { select: { priceAmount: true, status: true, payments: { where: { purpose: "REGISTRATION" }, orderBy: { createdAt: "desc" }, take: 1, select: { status: true } } } },
      },
      orderBy: { createdAt: "desc" }, take: 1000,
    }),
    db.affiliatePayout.findMany({
      include: {
        affiliate: {
          include: {
            user: { select: { email: true, profile: { select: { fullName: true } } } },
            program: { include: { competition: { select: { name: true } } } },
          },
        },
        history: { orderBy: { createdAt: "asc" } },
      },
      orderBy: { requestedAt: "desc" }, take: 500,
    }),
  ]);
  const countBy = (items: Array<{ status: string }>, status: string) => items.filter((item) => item.status === status).length;
  return {
    competitions,
    programs: programs.map((p) => ({ ...p, referralDiscount: p.referralDiscount.toString(), feeTiers: p.feeTiers.map((t) => ({ ...t, feeAmount: t.feeAmount.toString() })), bonusTiers: p.bonusTiers.map((t) => ({ ...t, bonusPerReferral: t.bonusPerReferral.toString() })) })),
    applications: applications.map((a) => ({ id: a.id, status: a.status, submittedAt: a.submittedAt, reviewNote: a.reviewNote, programId: a.programId, event: a.program.competition.name, userId: a.user.id, email: a.user.email, name: a.user.profile?.fullName ?? "Peserta", vipActive: a.user.registrations.some((registration) => registration.competitionId === a.program.competition.id) })),
    affiliates: affiliates.map((a) => ({ id: a.id, programId: a.programId, status: a.status, joinedAt: a.joinedAt, event: a.program.competition.name, userId: a.userId, email: a.user.email, name: a.user.profile?.fullName ?? "Peserta", code: a.code?.code ?? null, codeConfirmed: a.code?.isConfirmed ?? false, codeActive: a.code?.isActive ?? false, validCount: a.earningSnapshots[0]?.validReferralCount ?? 0, fee: (a.earningSnapshots[0]?.feeAmount ?? BigInt(0)).toString(), bonus: (a.earningSnapshots[0]?.bonusAmount ?? BigInt(0)).toString(), total: (a.earningSnapshots[0]?.totalAmount ?? BigInt(0)).toString(), pending: a.referrals.filter((r) => r.status === "WAITING_PAYMENT" || r.status === "WAITING_VERIFICATION").length })),
    referrals: referrals.map((r) => ({ id: r.id, programId: r.affiliate.programId, status: r.status, event: r.affiliate.program.competition.name, owner: r.affiliate.user.profile?.fullName ?? "Affiliate", code: r.code.code, buyer: r.buyer.profile?.fullName ?? "Peserta", amount: r.finalAmount.toString(), discount: r.discountAmount.toString(), paymentStatus: r.registration.payments[0]?.status ?? "PENDING", registrationStatus: r.registration.status, createdAt: r.createdAt })),
    payouts: payouts.map((p) => ({ id: p.id, programId: p.affiliate.programId, status: p.status, amount: p.amount.toString(), requestedAt: p.requestedAt, paidAt: p.paidAt, paymentNote: p.paymentNote, proofKey: p.paymentProofKey, event: p.affiliate.program.competition.name, name: p.affiliate.user.profile?.fullName ?? "Peserta", email: p.affiliate.user.email, affiliateId: p.affiliateId, history: p.history })),
    overview: {
      activeAffiliates: affiliates.filter((a) => a.status === "ACTIVE").length,
      newApplications: countBy(applications, "PENDING"),
      validReferrals: countBy(referrals, "VALID"),
      pendingReferrals: referrals.filter((r) => r.status === "WAITING_PAYMENT" || r.status === "WAITING_VERIFICATION").length,
      fee: affiliates.reduce((sum, a) => sum + (a.earningSnapshots[0]?.feeAmount ?? BigInt(0)), BigInt(0)).toString(),
      bonus: affiliates.reduce((sum, a) => sum + (a.earningSnapshots[0]?.bonusAmount ?? BigInt(0)), BigInt(0)).toString(),
      unpaidBalance: affiliates.reduce((sum, a) => sum + (a.earningSnapshots[0]?.totalAmount ?? BigInt(0)) - a.payouts.filter((p) => p.status === "PAID").reduce((sub, p) => sub + p.amount, BigInt(0)), BigInt(0)).toString(),
      requestedPayouts: countBy(payouts, "REQUESTED"),
      paid: payouts.filter((p) => p.status === "PAID").reduce((sum, p) => sum + p.amount, BigInt(0)).toString(),
    },
  };
}
