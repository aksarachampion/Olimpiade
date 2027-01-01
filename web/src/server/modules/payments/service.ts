import "server-only";
import { z } from "zod";
import { Prisma, type PaymentStatus, type PaymentVerificationMethod } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db, type Tx } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { invoiceNumber, paymentReference } from "@/server/lib/codes";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { notify } from "@/server/modules/notifications/service";
import { getProfile, isProfileComplete } from "@/server/modules/profile/service";
import { vipAddonPrice } from "@/lib/pricing";
import { isSubjectForEducationLevel } from "@/lib/registration-flow";
import { openLevelIdsFor } from "@/server/modules/master/eligibility";
import { isRegistrationOpen } from "@/server/modules/competitions/service";
import { activateFreeRegistrationIfReady, activateRegistration, pricingOf } from "@/server/modules/registrations/service";
import { getProvider } from "./provider";
import { staticQrisConfigured } from "@/server/modules/payments/static-qris";
import { canReviewUploadedProof, isAllowedPaymentTransition, type ReviewablePaymentStatus } from "./policies";
import { markReferralPaymentRetry, markReferralValid } from "@/server/modules/affiliate/service";
import { EVALUATION_ACCESS_PRICE } from "@/lib/tryout";

/**
 * M-07 Pembayaran VIP.
 * ATURAN UTAMA (BRL-PAY-05): status PAID hanya dari
 *   (a) webhook bertanda tangan valid + konfirmasi inquiry ke provider, atau
 *   (b) verifikasi manual staf dengan alasan (tercatat di audit log).
 * Redirect browser / screenshot / klaim peserta tidak pernah mengubah status.
 */

const OPEN: PaymentStatus[] = ["PENDING", "PROCESSING"];
const REUSABLE: PaymentStatus[] = [...OPEN, "PENDING_VERIFICATION", "REJECTED"];

/** Buat (atau pakai ulang) tagihan QRIS VIP atau biaya mapel Gratis di atas lima. */
export async function createPayment(actor: Actor, registrationId: string, idempotencyKey: string) {
  if (!/^[\w-]{8,100}$/.test(idempotencyKey)) throw new AppError("VALIDATION", "Idempotency key tidak valid.");

  const reg = await db.registration.findFirst({
    where: { id: registrationId, userId: actor.id },
    include: { competition: true, user: true },
  });
  if (!reg) throw notFound("Pendaftaran");
  const awaitingVipPayment = reg.registrationType === "VIP" && reg.status === "AWAITING_PAYMENT";
  const awaitingFreeAddon = reg.registrationType === "FREE" && reg.status === "PENDING_REVIEW" && reg.priceAmount > BigInt(0);
  if (!awaitingVipPayment && !awaitingFreeAddon) {
    throw invalidState("Pendaftaran ini tidak sedang menunggu pembayaran.");
  }

  if (!(await staticQrisConfigured())) throw new AppError("INVALID_STATE", "QRIS statis panitia belum tersedia. Hubungi administrator.");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + reg.competition.paymentExpiryMinutes * 60_000);
  const result = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${registrationId}, 907114))`;
    const same = await tx.payment.findUnique({ where: { idempotencyKey } });
    if (same) {
      if (same.registrationId !== registrationId) throw new AppError("CONFLICT", "Idempotency key sudah dipakai.");
      return { payment: same, created: false };
    }
    // Bukti yang sedang diverifikasi panitia tetap dipakai walau lewat batas waktu (cegah bayar dua kali).
    const open = await tx.payment.findFirst({
      where: { registrationId, purpose: "REGISTRATION", OR: [{ status: "PENDING_VERIFICATION" }, { status: { in: REUSABLE }, expiresAt: { gt: now } }] },
      orderBy: { createdAt: "desc" },
    });
    if (open) return { payment: open, created: false };
    const alreadyPaid = await tx.payment.findFirst({ where: { registrationId, purpose: "REGISTRATION", status: "PAID" }, orderBy: { createdAt: "desc" } });
    if (alreadyPaid) return { payment: alreadyPaid, created: false };
    // Tagihan lama yang sudah lewat batas waktu ditandai EXPIRED (riwayat tetap disimpan), supaya tidak ada tagihan
    // yang masih tampak aktif berdampingan dengan tagihan baru.
    const stale = await tx.payment.findMany({
      where: { registrationId, purpose: "REGISTRATION", status: { in: [...OPEN] }, expiresAt: { lte: now } },
      select: { id: true, status: true },
    });
    for (const old of stale) {
      const changed = await tx.payment.updateMany({ where: { id: old.id, status: old.status }, data: { status: "EXPIRED" } });
      if (changed.count !== 1) continue;
      await tx.paymentStatusHistory.create({ data: { paymentId: old.id, previous: old.status, status: "EXPIRED", method: "MANUAL", note: "Batas waktu tagihan habis; peserta membuat tagihan QRIS baru." } });
    }
    const payment = await tx.payment.create({
      data: { registrationId, reference: paymentReference(), invoiceNumber: invoiceNumber(), provider: "STATIC_MANUAL", amount: reg.priceAmount, expiresAt, idempotencyKey, qrPayload: "/api/payments/qris" },
    });
    await tx.paymentStatusHistory.create({ data: { paymentId: payment.id, status: "PENDING", note: "Tagihan QRIS dibuat." } });
    return { payment, created: true };
  });
  return result.payment;
}

export const evaluationSchema = z.object({
  competitionId: z.string().uuid(),
  idempotencyKey: z.string().regex(/^[\w-]{8,100}$/, "Idempotency key tidak valid."),
});

/**
 * Tagihan akses evaluasi & pembahasan pasca-event (peserta Gratis, event IRT). Satu event per pembelian;
 * tidak mengubah skor maupun leaderboard. Memakai alur QRIS & verifikasi yang sama.
 */
export async function createEvaluationPayment(actor: Actor, raw: unknown) {
  const input = evaluationSchema.parse(raw);
  const reg = await db.registration.findUnique({
    where: { userId_competitionId: { userId: actor.id, competitionId: input.competitionId } },
    include: { competition: true },
  });
  if (!reg || reg.status !== "ACTIVE") throw notFound("Pendaftaran");
  if (reg.competition.scoringMethod !== "IRT_2PL") throw invalidState("Event ini tidak menjual akses evaluasi.");
  if (!reg.competition.eventEndAt || new Date() <= reg.competition.eventEndAt) throw invalidState("Akses evaluasi bisa dibeli setelah event berakhir.");
  if (reg.registrationType === "VIP") throw invalidState("Peserta VIP sudah mendapat akses evaluasi.");
  if (!(await staticQrisConfigured())) throw new AppError("INVALID_STATE", "QRIS statis panitia belum tersedia. Hubungi administrator.");

  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${reg.id}, 781001))`;
    const same = await tx.payment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (same) {
      if (same.registrationId !== reg.id || same.purpose !== "EVALUATION_ACCESS") throw new AppError("CONFLICT", "Idempotency key sudah dipakai.");
      return same;
    }
    if (await tx.eventEvaluationAccess.findUnique({ where: { userId_competitionId: { userId: actor.id, competitionId: input.competitionId } } })) {
      throw invalidState("Akses evaluasi event ini sudah aktif.");
    }
    const now = new Date();
    const open = await tx.payment.findFirst({
      where: { registrationId: reg.id, purpose: "EVALUATION_ACCESS", OR: [{ status: "PENDING_VERIFICATION" }, { status: { in: REUSABLE }, expiresAt: { gt: now } }] },
      orderBy: { createdAt: "desc" },
    });
    if (open) return open;
    const payment = await tx.payment.create({
      data: {
        registrationId: reg.id,
        purpose: "EVALUATION_ACCESS",
        reference: paymentReference(),
        invoiceNumber: invoiceNumber(),
        provider: "STATIC_MANUAL",
        qrPayload: "/api/payments/qris",
        amount: BigInt(EVALUATION_ACCESS_PRICE),
        expiresAt: new Date(now.getTime() + reg.competition.paymentExpiryMinutes * 60_000),
        idempotencyKey: input.idempotencyKey,
      },
    });
    await tx.paymentStatusHistory.create({ data: { paymentId: payment.id, status: "PENDING", note: "Tagihan akses evaluasi dibuat." } });
    await writeAudit(tx, { actor, action: "PAYMENT.EVALUATION_CREATE", entityType: "payments", entityId: payment.id, after: { competitionId: input.competitionId, amount: EVALUATION_ACCESS_PRICE } });
    return payment;
  });
}

export const subjectAddonSchema = z.object({
  registrationId: z.string().uuid(),
  competitionSubjectIds: z.array(z.string().uuid()).min(1, "Pilih minimal satu mapel tambahan"),
  idempotencyKey: z.string().regex(/^[\w-]{8,100}$/, "Idempotency key tidak valid."),
});

/**
 * Tambah mapel setelah pendaftaran aktif (VIP maupun Gratis). Biaya = selisih harga
 * (lib/pricing → vipAddonPrice): selama masih di dalam kuota "termasuk" (5 mapel) langsung aktif
 * tanpa biaya; di atasnya +Rp10.000/mapel lewat tagihan QRIS dan mapel aktif otomatis saat lunas.
 * Hanya selama pendaftaran event masih dibuka.
 */
export async function requestSubjectAddon(actor: Actor, raw: unknown) {
  const input = subjectAddonSchema.parse(raw);
  const ids = [...new Set(input.competitionSubjectIds)].sort();
  const profile = await getProfile(actor.id);
  if (!profile || !isProfileComplete(profile) || !profile.educationLevelId) throw invalidState("Lengkapi profil dan jenjang pendidikan sebelum menambah mapel.");
  const profileEducationLevelId = profile.educationLevelId;
  const staticQrConfigured = await staticQrisConfigured();

  const same = await db.payment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (same) {
    if (same.registrationId !== input.registrationId) throw new AppError("CONFLICT", "Idempotency key sudah dipakai.");
    return { added: false as const, payment: same };
  }

  const result = await db.$transaction(async (tx) => {
    // Satu permintaan tambah mapel per pendaftaran dalam satu waktu (kunci sama dengan markPaid).
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.registrationId}, 781001))`;
    const same = await tx.payment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (same) {
      if (same.registrationId !== input.registrationId) throw new AppError("CONFLICT", "Idempotency key sudah dipakai.");
      return { added: false as const, payment: same, reused: true };
    }
    const reg = await tx.registration.findFirst({
      where: { id: input.registrationId, userId: actor.id },
      include: {
        competition: { include: { subjects: { include: { subject: true } } } },
        subjects: { select: { competitionSubjectId: true } },
        user: { select: { email: true } },
      },
    });
    if (!reg) throw notFound("Pendaftaran");
    if (!isSubjectForEducationLevel(reg.educationLevelId, profileEducationLevelId)) throw new AppError("VALIDATION", "Jenjang profilmu berbeda dari jenjang pendaftaran ini. Hubungi panitia sebelum menambah mapel.");
    const c = reg.competition;
    if (reg.status !== "ACTIVE") throw invalidState("Tambah mapel bisa dilakukan setelah pendaftaranmu aktif.");
    if (!isRegistrationOpen(c)) throw new AppError("WINDOW_CLOSED", "Tambah mapel hanya bisa selama pendaftaran event dibuka.");

    const owned = new Set(reg.subjects.map((s) => s.competitionSubjectId));
    const byId = new Map(c.subjects.map((s) => [s.id, s]));
    const openLevelIds = await openLevelIdsFor(profileEducationLevelId, tx);
    for (const id of ids) {
      const cs = byId.get(id);
      if (!cs || !cs.subject.isActive) throw new AppError("VALIDATION", "Mata pelajaran tidak tersedia di event ini.");
      if (!isSubjectForEducationLevel(cs.subject.educationLevelId, profileEducationLevelId, openLevelIds)) throw new AppError("VALIDATION", `${cs.subject.name} tidak sesuai jenjang profilmu.`);
      if (owned.has(id)) throw new AppError("CONFLICT", `${cs.subject.name} sudah ada di pendaftaranmu.`);
    }
    if (owned.size + ids.length > c.maxSubjectsVip) {
      throw new AppError("VALIDATION", `Maksimal ${c.maxSubjectsVip} mapel. Kamu sudah punya ${owned.size}.`);
    }

    const amount = BigInt(vipAddonPrice(owned.size, ids.length, pricingOf(c, reg.registrationType)));
    const names = ids.map((id) => byId.get(id)!.subject.name).join(", ");

    // Masih dalam kuota mapel yang termasuk harga VIP → langsung ditambahkan tanpa tagihan.
    if (amount === BigInt(0)) {
      await cancelOpenAddons(tx, reg.id, "Dibatalkan: mapel ditambahkan lewat kuota gratis, harga tagihan lama tidak berlaku");
      await tx.registrationSubject.createMany({
        data: ids.map((competitionSubjectId) => ({ registrationId: reg.id, competitionSubjectId })),
        skipDuplicates: true,
      });
      await writeAudit(tx, { actor, action: "REGISTRATION.ADD_SUBJECTS", entityType: "registrations", entityId: reg.id, after: { added: ids, amount: 0 } });
      await notify(tx, actor.id, "REGISTRATION_ACTIVE", `Mapel ${names} sudah ditambahkan ke pendaftaranmu.`);
      return { added: true as const, payment: null, reg };
    }
    if (!staticQrConfigured) throw new AppError("INVALID_STATE", "QRIS statis panitia belum diunggah. Hubungi administrator.");

    // Tagihan tambah mapel yang masih terbuka: pilihan sama → pakai ulang, beda → batalkan yang lama.
    const now = new Date();
    // Tagihan yang buktinya sedang/akan ditinjau admin tidak bisa dibatalkan → jangan buat tagihan baru
    // (cegah bayar dua kali untuk mapel yang sama).
    const underReview = await tx.payment.findFirst({
      where: {
        registrationId: reg.id,
        purpose: "SUBJECT_ADDON",
        OR: [{ status: "PENDING_VERIFICATION" }, { status: "REJECTED", expiresAt: { gt: now } }],
      },
      select: { status: true },
    });
    if (underReview) {
      throw invalidState(
        underReview.status === "PENDING_VERIFICATION"
          ? "Bukti pembayaran tambah mapel sebelumnya masih diverifikasi panitia. Tunggu hasilnya dulu."
          : "Bukti pembayaran tambah mapel sebelumnya ditolak. Perbaiki buktinya di menu Pembayaran dulu.",
      );
    }
    const openAddons = await tx.payment.findMany({
      where: { registrationId: reg.id, purpose: "SUBJECT_ADDON", status: { in: OPEN }, expiresAt: { gt: now } },
    });
    const reuse = openAddons.find((p) => [...p.addonSubjectIds].sort().join() === ids.join() && p.amount === amount);
    if (reuse) return { added: false as const, payment: reuse, reg, reused: true };
    if (openAddons.length) await cancelOpenAddons(tx, reg.id, "Diganti tagihan tambah mapel yang baru");

    const payment = await tx.payment.create({
      data: {
        registrationId: reg.id,
        purpose: "SUBJECT_ADDON",
        addonSubjectIds: ids,
        reference: paymentReference(),
        invoiceNumber: invoiceNumber(),
        provider: "STATIC_MANUAL",
        qrPayload: "/api/payments/qris",
        amount,
        expiresAt: new Date(now.getTime() + c.paymentExpiryMinutes * 60_000),
        idempotencyKey: input.idempotencyKey,
      },
    });
    await writeAudit(tx, { actor, action: "PAYMENT.ADDON_CREATE", entityType: "payments", entityId: payment.id, after: { subjects: ids, amount } });
    return { added: false as const, payment, reg };
  });

  if (!result.payment || !("reg" in result) || !result.reg || ("reused" in result && result.reused)) return { added: result.added, payment: result.payment };
  return { added: false as const, payment: result.payment };
}

/**
 * Tandai lunas + aktifkan pendaftaran (status VIP). Satu-satunya jalan ke PAID.
 * Mengembalikan false bila pembayaran sudah final (dipanggil ulang = aman).
 */
export async function markPaid(
  tx: Tx,
  paymentId: string,
  opts: { method: PaymentVerificationMethod; paidAt: Date; verifiedBy?: Actor; proofFileKey?: string; feeAmount?: bigint; reason?: string },
) {
  let p = await tx.payment.findUnique({ where: { id: paymentId }, include: { registration: { include: { competition: true } } } });
  if (!p) throw notFound("Pembayaran");
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${p.registrationId}, 781001))`;
  p = await tx.payment.findUnique({ where: { id: paymentId }, include: { registration: { include: { competition: true } } } });
  if (!p) throw notFound("Pembayaran");
  if (p.status === "PAID") return false;
  if (p.status === "CANCELLED" || p.status === "FAILED") {
    // Uang masuk untuk tagihan yang sudah ditutup → catat sebagai anomali, jangan diam-diam diaktifkan.
    await tx.payment.update({ where: { id: p.id }, data: { failureReason: `ANOMALI: dana diterima pada tagihan ${p.status}` } });
    return false;
  }
  if (!isAllowedPaymentTransition(p.status, "PAID")) throw invalidState("Transisi pembayaran menjadi lunas tidak diizinkan.");

  if (p.purpose === "SUBJECT_ADDON") return markAddonPaid(tx, p, opts);
  if (p.purpose === "EVALUATION_ACCESS") return markEvaluationPaid(tx, p, opts);

  const alreadyPaid = await tx.payment.findFirst({ where: { registrationId: p.registrationId, purpose: "REGISTRATION", status: "PAID" } });
  if (alreadyPaid) {
    await tx.payment.update({ where: { id: p.id }, data: { failureReason: "ANOMALI: pembayaran ganda, perlu refund" } });
    return false;
  }

  const transitioned = await tx.payment.updateMany({
    where: { id: p.id, status: p.status },
    data: {
      status: "PAID",
      paidAt: opts.paidAt,
      verificationMethod: opts.method,
      verifiedById: opts.verifiedBy?.id,
      manualProofFileKey: opts.proofFileKey,
      feeAmount: opts.feeAmount,
      failureReason: null,
    },
  });
  if (transitioned.count !== 1) return false;
  await tx.paymentStatusHistory.create({ data: { paymentId: p.id, actorUserId: opts.verifiedBy?.id, previous: p.status, status: "PAID", method: opts.method, note: opts.reason } });
  // Tagihan harus cocok dengan harga pendaftaran saat ini. Gratis dengan mapel tambahan aktif
  // hanya setelah bukti promosi juga disetujui.
  const priceMatches = p.purpose === "REGISTRATION" && p.amount === p.registration.priceAmount && (
    (p.registration.registrationType === "VIP" && p.registration.status === "AWAITING_PAYMENT") ||
    (p.registration.registrationType === "FREE" && p.registration.status === "PENDING_REVIEW" && p.amount > BigInt(0))
  );
  const activated = priceMatches
    ? p.registration.registrationType === "VIP"
      ? await activateRegistration(tx, p.registrationId, opts.paidAt)
      : await activateFreeRegistrationIfReady(tx, p.registrationId, opts.paidAt)
    : false;
  if (activated && p.registration.registrationType === "VIP") await markReferralValid(tx, p.registrationId);
  if (!priceMatches || (p.registration.registrationType === "VIP" && !activated)) {
    // Mis. pendaftaran sudah dibatalkan peserta sebelum dana masuk → panitia tindak lanjuti (refund/aktivasi).
    await tx.payment.update({
      where: { id: p.id },
      data: {
        failureReason: priceMatches
          ? `ANOMALI: dana diterima tapi pendaftaran berstatus ${p.registration.status}`
          : `ANOMALI: tagihan tidak cocok dengan pendaftaran saat ini (${p.registration.registrationType}, Rp${p.registration.priceAmount}), perlu ditinjau`,
      },
    });
  }
  await writeAudit(tx, {
    actor: opts.verifiedBy ?? null,
    action: opts.method === "MANUAL" ? "PAYMENT.VERIFY_MANUAL" : "PAYMENT.PAID",
    entityType: "payments",
    entityId: p.id,
    before: { status: p.status },
    after: { status: "PAID", method: opts.method },
    reason: opts.reason,
  });
  if (activated) await notify(tx, p.registration.userId, "PAYMENT_PAID", `Pembayaran ${p.invoiceNumber} diterima. Pendaftaran ${p.registration.competition.name} telah aktif.`, { email: true });
  return true;
}

type MarkPaidOpts = Parameters<typeof markPaid>[2];

/** Lunas untuk akses evaluasi → akses event itu saja dibuka untuk pembeli. */
async function markEvaluationPaid(
  tx: Tx,
  p: Prisma.PaymentGetPayload<{ include: { registration: { include: { competition: true } } } }>,
  opts: MarkPaidOpts,
) {
  const transitioned = await tx.payment.updateMany({
    where: { id: p.id, status: p.status },
    data: {
      status: "PAID",
      paidAt: opts.paidAt,
      verificationMethod: opts.method,
      verifiedById: opts.verifiedBy?.id,
      manualProofFileKey: opts.proofFileKey,
      feeAmount: opts.feeAmount,
      failureReason: null,
    },
  });
  if (transitioned.count !== 1) return false;
  await tx.paymentStatusHistory.create({ data: { paymentId: p.id, actorUserId: opts.verifiedBy?.id, previous: p.status, status: "PAID", method: opts.method, note: opts.reason } });

  const reg = p.registration;
  const owned = await tx.eventEvaluationAccess.findUnique({ where: { userId_competitionId: { userId: reg.userId, competitionId: reg.competitionId } } });
  const anomaly = owned ? "akses evaluasi sudah aktif (pembayaran ganda), perlu refund" : p.amount !== BigInt(EVALUATION_ACCESS_PRICE) ? "nominal tidak sesuai harga akses evaluasi" : null;
  if (anomaly) await tx.payment.update({ where: { id: p.id }, data: { failureReason: `ANOMALI: ${anomaly}` } });
  else await tx.eventEvaluationAccess.create({ data: { userId: reg.userId, competitionId: reg.competitionId, paymentId: p.id } });

  await writeAudit(tx, {
    actor: opts.verifiedBy ?? null,
    action: opts.method === "MANUAL" ? "PAYMENT.VERIFY_MANUAL" : "PAYMENT.PAID",
    entityType: "payments",
    entityId: p.id,
    before: { status: p.status },
    after: { status: "PAID", method: opts.method, purpose: "EVALUATION_ACCESS", granted: !anomaly },
    reason: opts.reason,
  });
  if (!anomaly) await notify(tx, reg.userId, "PAYMENT_PAID", `Pembayaran ${p.invoiceNumber} diterima. Evaluasi & pembahasan ${reg.competition.name} sudah terbuka.`, { email: true });
  return true;
}

/** Batalkan tagihan tambah mapel yang masih terbuka (dengan riwayat status). */
async function cancelOpenAddons(tx: Tx, registrationId: string, reason: string) {
  const open = await tx.payment.findMany({
    where: { registrationId, purpose: "SUBJECT_ADDON", status: { in: OPEN } },
    select: { id: true, status: true },
  });
  for (const p of open) {
    const res = await tx.payment.updateMany({ where: { id: p.id, status: p.status }, data: { status: "CANCELLED", failureReason: reason } });
    if (res.count) await tx.paymentStatusHistory.create({ data: { paymentId: p.id, previous: p.status, status: "CANCELLED", note: reason } });
  }
}

/** Lunas untuk tagihan tambah mapel → mapel baru ditambahkan ke pendaftaran. */
async function markAddonPaid(
  tx: Tx,
  p: Prisma.PaymentGetPayload<{ include: { registration: { include: { competition: true } } } }>,
  opts: MarkPaidOpts,
) {
  const transitioned = await tx.payment.updateMany({
    where: { id: p.id, status: p.status },
    data: {
      status: "PAID",
      paidAt: opts.paidAt,
      verificationMethod: opts.method,
      verifiedById: opts.verifiedBy?.id,
      manualProofFileKey: opts.proofFileKey,
      feeAmount: opts.feeAmount,
      failureReason: null,
    },
  });
  if (transitioned.count !== 1) return false;

  await tx.paymentStatusHistory.create({ data: { paymentId: p.id, actorUserId: opts.verifiedBy?.id, previous: p.status, status: "PAID", method: opts.method, note: opts.reason } });

  const reg = p.registration;
  const owned = await tx.registrationSubject.findMany({ where: { registrationId: reg.id }, select: { competitionSubjectId: true } });
  const have = new Set(owned.map((s) => s.competitionSubjectId));
  const toAdd = p.addonSubjectIds.filter((id) => !have.has(id));

  let anomaly: string | null = null;
  if (reg.status !== "ACTIVE") anomaly = `dana diterima tapi pendaftaran berstatus ${reg.status}`;
  else if (toAdd.length === 0) anomaly = "mapel sudah terdaftar semua (pembayaran ganda), perlu refund";
  else if (have.size + toAdd.length > reg.competition.maxSubjectsVip) anomaly = `melampaui batas ${reg.competition.maxSubjectsVip} mapel, perlu ditinjau/refund`;
  else {
    // Harga dihitung ulang terhadap jumlah mapel saat ini: tagihan lama bisa jadi kurang/lebih bayar.
    const due = BigInt(vipAddonPrice(have.size, toAdd.length, pricingOf(reg.competition, reg.registrationType)));
    if (due !== p.amount) anomaly = `nominal tagihan (${p.amount}) tidak sesuai harga saat ini (${due}), perlu ditinjau`;
  }

  if (anomaly) {
    await tx.payment.update({ where: { id: p.id }, data: { failureReason: `ANOMALI: ${anomaly}` } });
  } else {
    await tx.registrationSubject.createMany({
      data: toAdd.map((competitionSubjectId) => ({ registrationId: reg.id, competitionSubjectId, addedByPaymentId: p.id })),
      skipDuplicates: true,
    });
    await tx.registration.update({ where: { id: reg.id }, data: { priceAmount: { increment: p.amount } } });
  }

  await writeAudit(tx, {
    actor: opts.verifiedBy ?? null,
    action: opts.method === "MANUAL" ? "PAYMENT.VERIFY_MANUAL" : "PAYMENT.PAID",
    entityType: "payments",
    entityId: p.id,
    before: { status: p.status },
    after: { status: "PAID", method: opts.method, purpose: "SUBJECT_ADDON", added: anomaly ? [] : toAdd },
    reason: opts.reason,
  });
  if (!anomaly) {
    await notify(tx, reg.userId, "PAYMENT_PAID", `Pembayaran ${p.invoiceNumber} diterima. ${toAdd.length} mapel tambahan sudah aktif di ${reg.competition.name}.`, { email: true });
  }
  return true;
}

/** API-PAY-03: terima webhook provider. Selalu simpan log mentah dulu. */
export async function handleWebhook(providerCode: string, headers: Headers, rawBody: string) {
  const provider = getProvider(providerCode);
  let parsed;
  try {
    parsed = await provider.parseWebhook(headers, rawBody);
  } catch {
    parsed = { signatureValid: false } as Awaited<ReturnType<typeof provider.parseWebhook>>;
  }

  let payload: Prisma.InputJsonValue;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    payload = { raw: rawBody.slice(0, 5000) };
  }
  const safeHeaders = { "content-type": headers.get("content-type"), "user-agent": headers.get("user-agent") };

  let log;
  try {
    log = await db.paymentWebhook.create({
      data: { provider: provider.code, providerEventId: parsed.eventId, headers: safeHeaders, payload, signatureValid: parsed.signatureValid },
    });
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    // Event yang sama dikirim ulang: abaikan hanya bila percobaan sebelumnya sudah tuntas.
    // Percobaan yang gagal/terputus (RECEIVED, ERROR, INVALID) diproses ulang dengan data terbaru.
    const prev = await db.paymentWebhook.findFirst({ where: { provider: provider.code, providerEventId: parsed.eventId } });
    if (!prev || prev.processingStatus === "PROCESSED") return { status: "IGNORED_DUPLICATE" as const };
    log = await db.paymentWebhook.update({
      where: { id: prev.id },
      data: { headers: safeHeaders, payload, signatureValid: parsed.signatureValid, processingStatus: "RECEIVED", errorMessage: null, processedAt: null },
    });
  }

  const finish = (processingStatus: "PROCESSED" | "INVALID" | "ERROR", paymentId?: string, errorMessage?: string) =>
    db.paymentWebhook.update({ where: { id: log.id }, data: { processingStatus, paymentId, errorMessage, processedAt: new Date() } });

  if (!parsed.signatureValid) {
    await finish("INVALID", undefined, "Signature tidak valid — status tidak diubah");
    return { status: "INVALID" as const };
  }
  const payment = parsed.reference ? await db.payment.findUnique({ where: { reference: parsed.reference } }) : null;
  if (!payment) {
    await finish("ERROR", undefined, "Referensi tidak dikenal");
    return { status: "ERROR" as const };
  }
  if (payment.provider !== provider.code) {
    await finish("INVALID", payment.id, "Provider callback tidak sesuai dengan transaksi.");
    return { status: "INVALID" as const };
  }
  if (parsed.amount !== undefined && parsed.amount !== payment.amount) {
    await db.payment.update({ where: { id: payment.id }, data: { failureReason: "ANOMALI: nominal notifikasi provider tidak cocok dengan tagihan" } });
    await finish("ERROR", payment.id, "Nominal notifikasi provider tidak cocok; status tidak diubah");
    return { status: "ERROR" as const };
  }

  try {
  if (parsed.status === "PAID") {
    // Konfirmasi kedua: tanya langsung ke provider sebelum menandai lunas.
    const check = await provider.inquiry(payment.reference, payment.amount);
    if (check.status !== "PAID") {
      await finish("ERROR", payment.id, `Inquiry tidak membenarkan status PAID (${check.status})`);
      return { status: "ERROR" as const };
    }
    if (check.amount !== undefined && check.amount !== payment.amount) {
      await db.payment.update({ where: { id: payment.id }, data: { failureReason: "ANOMALI: nominal inquiry provider tidak cocok dengan tagihan" } });
      await finish("ERROR", payment.id, "Nominal inquiry provider tidak cocok; status tidak diubah");
      return { status: "ERROR" as const };
    }
    await db.$transaction((tx) =>
      markPaid(tx, payment.id, { method: "WEBHOOK", paidAt: parsed.paidAt ?? check.paidAt ?? new Date(), feeAmount: parsed.feeAmount }),
    );
  } else if (parsed.status === "PROCESSING") {
    await db.$transaction(async (tx) => {
      const updated = await tx.payment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "PROCESSING" } });
      if (updated.count) await tx.paymentStatusHistory.create({ data: { paymentId: payment.id, previous: "PENDING", status: "PROCESSING", method: "WEBHOOK", note: "Provider menerima pembayaran." } });
    });
  } else if (parsed.status === "FAILED" || parsed.status === "EXPIRED") {
    await db.$transaction(async (tx) => {
      const updated = await tx.payment.updateMany({ where: { id: payment.id, status: { in: OPEN } }, data: { status: parsed.status } });
      if (updated.count) await tx.paymentStatusHistory.create({ data: { paymentId: payment.id, previous: payment.status, status: parsed.status!, method: "WEBHOOK", note: `Status dikonfirmasi provider: ${parsed.status}.` } });
    });
  }
  } catch (err) {
    await finish("ERROR", payment.id, err instanceof Error ? err.message.slice(0, 500) : "Gagal memproses").catch(() => {});
    throw err;
  }
  await finish("PROCESSED", payment.id);
  return { status: "PROCESSED" as const };
}

/** Job: tagihan lewat batas waktu → EXPIRED (dijalankan berkala). */
export async function expireOverduePayments(now = new Date()) {
  const overdue = await db.payment.findMany({
    where: { status: { in: OPEN }, expiresAt: { lt: now } },
    select: { id: true, status: true, purpose: true, invoiceNumber: true, registration: { select: { userId: true } } },
    take: 500,
  });
  for (const p of overdue) {
    await db.$transaction(async (tx) => {
      const res = await tx.payment.updateMany({ where: { id: p.id, status: p.status }, data: { status: "EXPIRED" } });
      if (res.count) {
        await tx.paymentStatusHistory.create({ data: { paymentId: p.id, previous: p.status, status: "EXPIRED", note: "Tagihan melewati waktu kedaluwarsa." } });
        await notify(
          tx,
          p.registration.userId,
          "PAYMENT_EXPIRED",
          p.purpose === "SUBJECT_ADDON"
            ? `Tagihan tambah mapel ${p.invoiceNumber} kedaluwarsa. Pilih ulang mapel di halaman Event untuk membuat tagihan baru.`
            : `Tagihan ${p.invoiceNumber} kedaluwarsa. Buat tagihan baru dari menu Pembayaran.`,
        );
      }
    });
  }
  return overdue.length;
}

export const manualVerifySchema = z.object({
  reason: z.string().trim().min(10, "Alasan minimal 10 karakter"),
  bankReference: z.string().trim().min(3, "Isi referensi mutasi"),
  proofFileKey: z.string().optional(),
});

export const paymentReviewSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("APPROVE"), note: z.string().trim().max(500).optional() }),
  z.object({ decision: z.literal("REJECT"), note: z.string().trim().min(5, "Alasan penolakan minimal 5 karakter.").max(500) }),
]);

/** Staff review of uploaded QRIS proof; upload itself never settles the payment. */
export async function reviewPaymentProof(actor: Actor, paymentId: string, raw: unknown) {
  const input = paymentReviewSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: paymentId }, include: { registration: { select: { id: true, userId: true } } } });
    if (!payment) throw notFound("Pembayaran");
    if (!canReviewUploadedProof(payment.status, Boolean(payment.manualProofFileKey))) throw invalidState("Pembayaran tidak sedang menunggu verifikasi bukti.");
    if (input.decision === "APPROVE") {
      const paid = await markPaid(tx, payment.id, { method: "MANUAL", paidAt: new Date(), verifiedBy: actor, proofFileKey: payment.manualProofFileKey!, reason: input.note ?? "Bukti QRIS disetujui admin." });
      if (!paid) {
        // markPaid mencatat anomali (mis. pembayaran ganda) → simpan catatannya, jangan di-rollback.
        const after = await tx.payment.findUnique({ where: { id: payment.id }, select: { failureReason: true } });
        if (after?.failureReason?.startsWith("ANOMALI")) return { status: "ANOMALY" as const, reason: after.failureReason };
        throw invalidState("Pembayaran sudah diproses.");
      }
      return { status: "PAID" as const };
    }
    const updated = await tx.payment.updateMany({ where: { id: payment.id, status: "PENDING_VERIFICATION" }, data: { status: "REJECTED", failureReason: input.note, manualProofUploadedAt: null } });
    if (updated.count !== 1) throw invalidState("Pembayaran sudah berubah; muat ulang data.");
    await tx.paymentStatusHistory.create({ data: { paymentId: payment.id, actorUserId: actor.id, previous: payment.status, status: "REJECTED", method: "MANUAL", note: input.note } });
    await markReferralPaymentRetry(tx, payment.registration.id);
    await writeAudit(tx, { actor, action: "PAYMENT.PROOF_REJECT", entityType: "payments", entityId: payment.id, before: { status: payment.status }, after: { status: "REJECTED" }, reason: input.note });
    await notify(tx, payment.registration.userId, "PAYMENT_REJECTED", `Bukti pembayaran ${payment.invoiceNumber} ditolak: ${input.note}. Silakan unggah ulang bukti yang benar.`);
    return { status: "REJECTED" as const, reason: input.note };
  });
}

/** UI-ADM-04 Verifikasi manual (cadangan bila gateway gangguan). Wajib alasan & bukti mutasi. */
export async function verifyManually(actor: Actor, paymentId: string, raw: unknown) {
  const input = manualVerifySchema.parse(raw);
  return db.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: paymentId }, select: { status: true, manualProofFileKey: true } });
    if (!payment || payment.status !== "PENDING_VERIFICATION" || !payment.manualProofFileKey) {
      throw invalidState("Pembayaran hanya dapat disetujui setelah peserta mengirim bukti yang menunggu verifikasi.");
    }
    const ok = await markPaid(tx, paymentId, {
      method: "MANUAL",
      paidAt: new Date(),
      verifiedBy: actor,
      proofFileKey: input.proofFileKey,
      reason: `${input.reason} · ref mutasi ${input.bankReference}`,
    });
    if (ok) return { ok: true as const };
    const after = await tx.payment.findUnique({ where: { id: paymentId }, select: { failureReason: true } });
    if (after?.failureReason?.startsWith("ANOMALI")) return { ok: false as const, anomaly: after.failureReason };
    throw invalidState("Pembayaran ini tidak bisa diverifikasi (sudah final atau ganda).");
  });
}

/** Cek ulang status ke provider (tombol "Cek ulang ke gateway"). */
export async function recheckWithProvider(actor: Actor, paymentId: string) {
  const p = await db.payment.findUnique({ where: { id: paymentId } });
  if (!p) throw notFound("Pembayaran");
  if (p.provider === "STATIC_MANUAL") return { status: p.status, changed: false, manualReviewRequired: true };
  if (!OPEN.includes(p.status) && p.status !== "EXPIRED") return { status: p.status, changed: false };
  const check = await getProvider(p.provider).inquiry(p.reference, p.amount);
  if (check.status === "PAID") {
    if (check.amount !== undefined && check.amount !== p.amount) {
      await db.payment.update({ where: { id: p.id }, data: { failureReason: "ANOMALI: nominal inquiry provider tidak cocok dengan tagihan" } });
      return { status: p.status, changed: false, anomaly: true };
    }
    const staff = actor.role !== "PARTICIPANT";
    const changed = await db.$transaction((tx) =>
      markPaid(tx, p.id, {
        method: "INQUIRY",
        paidAt: check.paidAt ?? new Date(),
        verifiedBy: staff ? actor : undefined,
        reason: staff ? "Inquiry ulang oleh panitia" : "Inquiry ulang oleh peserta",
      }),
    );
    return { status: "PAID" as const, changed };
  }
  return { status: p.status, changed: false };
}

export const paymentListSchema = z.object({
  tab: z.enum(["ALL", "WAITING", "PAID", "ANOMALY", "FAILED", "CANCELLED"]).default("ALL"),
  method: z.enum(["WEBHOOK", "INQUIRY", "MANUAL"]).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
}).refine((value) => !value.from || !value.to || value.from <= value.to, { path: ["to"], message: "Rentang tanggal tidak valid." });

/** UI-ADM-04 Tabel pembayaran: Menunggu · Lunas · Anomali · Gagal · Dibatalkan. */
export async function listPaymentsAdmin(raw: unknown) {
  const f = paymentListSchema.parse(raw);
  const byTab: Record<typeof f.tab, Prisma.PaymentWhereInput> = {
    ALL: {},
    WAITING: { status: { in: [...OPEN, "PENDING_VERIFICATION"] } },
    PAID: { status: "PAID" },
    ANOMALY: { failureReason: { startsWith: "ANOMALI" } },
    FAILED: { status: { in: ["FAILED", "EXPIRED", "REJECTED"] } },
    CANCELLED: { status: "CANCELLED" },
  };
  const where: Prisma.PaymentWhereInput = {
    ...byTab[f.tab],
    ...(f.method ? { verificationMethod: f.method } : {}),
    ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: new Date(`${f.from}T00:00:00+07:00`) } : {}), ...(f.to ? { lte: new Date(`${f.to}T23:59:59.999+07:00`) } : {}) } } : {}),
    ...(f.q
      ? {
          OR: [
            { reference: { contains: f.q, mode: "insensitive" } },
            { invoiceNumber: { contains: f.q, mode: "insensitive" } },
            // id bertipe UUID: hanya dicocokkan bila kata kunci berformat UUID (selain itu query gagal).
            ...(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(f.q) ? [{ id: f.q }] : []),
            { registration: { fullNameSnapshot: { contains: f.q, mode: "insensitive" } } },
            { registration: { user: { email: { contains: f.q, mode: "insensitive" } } } },
          ],
        }
      : {}),
  };
  const [total, rows, summary] = await db.$transaction([
    db.payment.count({ where }),
    db.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
      include: {
        registration: {
          select: {
            id: true,
            fullNameSnapshot: true,
            schoolNameSnapshot: true,
            priceAmount: true,
            registrationType: true,
            status: true,
            educationLevel: { select: { name: true, code: true } },
            user: { select: { id: true, name: true, email: true } },
            competition: { select: { name: true, vipPrice: true, vipIncludedSubjects: true, vipExtraSubjectPrice: true } },
            subjects: { include: { competitionSubject: { include: { subject: { select: { name: true } } } } } },
          },
        },
        statusHistory: { orderBy: { createdAt: "desc" }, include: { actor: { select: { name: true, email: true, role: true } } } },
      },
    }),
    db.payment.groupBy({ by: ["status"], orderBy: { status: "asc" }, _count: { _all: true }, _sum: { amount: true } }),
  ]);
  const named = await withItemNames(rows);
  return {
    total,
    page: f.page,
    pageSize: f.pageSize,
    rows: named.map((row) => ({ ...row, canBulkConfirm: isBulkConfirmable(row) })),
    summary,
  };
}

/**
 * Sama dengan kriteria `eligibleWhere` di /api/admin/registrations/bulk-review. Dipakai hanya
 * untuk menentukan checkbox di tabel; server bulk-review tetap memvalidasi ulang saat dijalankan.
 */
export function isBulkConfirmable(row: {
  purpose: "REGISTRATION" | "SUBJECT_ADDON" | "EVALUATION_ACCESS";
  status: ReviewablePaymentStatus;
  manualProofFileKey: string | null;
  manualProofUploadedAt: Date | null;
  registration: { registrationType: "FREE" | "VIP"; status: string };
}) {
  if (row.purpose !== "REGISTRATION" || row.status !== "PENDING_VERIFICATION") return false;
  if (!row.manualProofFileKey || !row.manualProofUploadedAt) return false;
  return (row.registration.registrationType === "VIP" && row.registration.status === "AWAITING_PAYMENT")
    || (row.registration.registrationType === "FREE" && row.registration.status === "PENDING_REVIEW");
}

/**
 * Nama item yang dibayar: tagihan tambah mapel → mapel tambahannya saja; tagihan pendaftaran →
 * mapel awal (bukan yang ditambahkan lewat tagihan lain).
 */
async function withItemNames<
  T extends {
    purpose: "REGISTRATION" | "SUBJECT_ADDON" | "EVALUATION_ACCESS";
    addonSubjectIds: string[];
    registration: { subjects: Array<{ addedByPaymentId: string | null; competitionSubject: { subject: { name: string } } }> };
  },
>(rows: T[]) {
  const ids = [...new Set(rows.flatMap((r) => r.addonSubjectIds))];
  const names = new Map(
    (ids.length
      ? await db.competitionSubject.findMany({ where: { id: { in: ids } }, select: { id: true, subject: { select: { name: true } } } })
      : []
    ).map((cs) => [cs.id, cs.subject.name]),
  );
  return rows.map((r) => ({
    ...r,
    itemNames:
      r.purpose === "EVALUATION_ACCESS"
        ? ["Evaluasi & pembahasan"]
        : r.purpose === "SUBJECT_ADDON"
        ? r.addonSubjectIds.map((id) => names.get(id) ?? "Mapel")
        : r.registration.subjects.filter((s) => !s.addedByPaymentId).map((s) => s.competitionSubject.subject.name),
  }));
}

export async function getPaymentDetail(paymentId: string) {
  const p = await db.payment.findUnique({
    where: { id: paymentId },
    include: {
      registration: {
        include: {
          user: { select: { id: true, name: true, email: true } },
          educationLevel: { select: { name: true, code: true } },
          competition: { select: { name: true, vipPrice: true, vipIncludedSubjects: true, vipExtraSubjectPrice: true } },
          subjects: { include: { competitionSubject: { include: { subject: { select: { name: true } } } } } },
        },
      },
      webhooks: { orderBy: { receivedAt: "asc" } },
      statusHistory: { orderBy: { createdAt: "asc" }, include: { actor: { select: { name: true, email: true, role: true } } } },
      verifiedBy: { select: { name: true } },
    },
  });
  if (!p) throw notFound("Pembayaran");
  const audit = await db.auditLog.findMany({ where: { entityType: "payments", entityId: paymentId }, orderBy: { createdAt: "asc" } });
  const [withItems] = await withItemNames([p]);
  return { ...withItems, audit };
}

/** Riwayat pembayaran milik peserta (untuk halaman "Pembayaran saya"). */
export function listMyPayments(userId: string) {
  return db.payment.findMany({
    where: { registration: { userId } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      invoiceNumber: true,
      reference: true,
      provider: true,
      purpose: true,
      addonSubjectIds: true,
      amount: true,
      status: true,
      expiresAt: true,
      paidAt: true,
      verificationMethod: true,
      qrPayload: true,
      createdAt: true,
      manualProofFileKey: true,
      manualProofUploadedAt: true,
      failureReason: true,
      expiryCase: { select: { status: true, reviewNote: true, proofUploadedAt: true } },
      registration: { select: { id: true, competition: { select: { name: true } } } },
    },
  });
}
