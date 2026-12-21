import "server-only";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { certificateNumber, verificationCode } from "@/server/lib/codes";
import { AppError, invalidState, notFound } from "@/server/lib/errors";
import { notify } from "@/server/modules/notifications/service";
import { MEDAL_INFO, resolveMedal, type MedalCategory } from "@/lib/medal";
import { resolveIssuingTemplate } from "./templates";

/**
 * M-12 Sertifikat per mata pelajaran.
 * Hak sertifikat berasal dari medal hasil ranking PUBLISHED pada setiap mapel: satu
 * peserta dapat memiliki satu sertifikat untuk setiap mapel dalam satu event.
 * Peserta Aktif juga menerima sertifikat (predikat Peserta Aktif, nilai B).
 * E-Sertifikat & E-Piagam adalah benefit jalur VIP: pendaftaran Gratis tidak diterbitkan sertifikat
 * (peringkat & medal tetap tampil di Hasil/Leaderboard).
 * File PDF dibuat saat diunduh dari data ini (lihat /api/sertifikat/[id]/pdf).
 */

/** Tipe sertifikat mengikuti medal: Gold/Silver/Bronze = WINNER, Peserta Aktif = PARTICIPATION. */
export function certificateTypeForMedal(medal: MedalCategory) {
  return medal === "PESERTA_AKTIF" ? ("PARTICIPATION" as const) : ("WINNER" as const);
}

export async function issueCertificates(actor: Actor, competitionSubjectId: string) {
  const run = await db.rankingRun.findFirst({
    where: { competitionSubjectId, status: "PUBLISHED" },
    include: {
      competitionSubject: { include: { subject: true } },
      results: {
        include: {
          examSession: { select: { registrationSubject: { select: { registration: { select: { fullNameSnapshot: true, schoolNameSnapshot: true, registrationType: true } } } } } },
        },
      },
    },
  });
  if (!run) throw invalidState("Ranking mapel ini belum dipublikasikan.");
  const competitionId = run.competitionSubject.competitionId;
  // Template aktif per tipe; tanpa template aktif dipakai "Desain bawaan" (lihat templates.ts).
  const tpl: Partial<Record<"WINNER" | "PARTICIPATION", string>> = {};
  const templateFor = async (type: "WINNER" | "PARTICIPATION") =>
    (tpl[type] ??= await db.$transaction((tx) => resolveIssuingTemplate(tx, actor, competitionId, type)));

  let issued = 0;
  let skippedActive = 0;
  let skippedFree = 0;
  for (const r of run.results) {
    const medal = resolveMedal(r.awardCategory, r.rank, run.participantCount);
    if (!medal) continue;
    if (r.examSession.registrationSubject.registration.registrationType !== "VIP") {
      skippedFree++;
      continue;
    }
    const type = certificateTypeForMedal(medal);
    // Satu sertifikat aktif per peserta per mapel. Perubahan hasil setelah terbit harus lewat koreksi resmi.
    const active = await db.certificate.findFirst({
      where: { userId: r.userId, competitionSubjectId, status: { not: "REVOKED" } },
      select: { id: true },
    });
    if (active) {
      skippedActive++;
      continue;
    }
    const reg = r.examSession.registrationSubject.registration;
    const templateId = await templateFor(type);
    await db.$transaction(async (tx) => {
      await tx.certificate.create({
        data: {
          certificateNumber: certificateNumber(type === "WINNER" ? "WIN" : "PRT"),
          verificationCode: verificationCode(),
          userId: r.userId,
          competitionId,
          competitionSubjectId,
          certificateTemplateId: templateId,
          type,
          rankingResultId: r.id,
          recipientName: reg.fullNameSnapshot,
          schoolName: reg.schoolNameSnapshot,
          status: "ISSUED",
          issuedAt: new Date(),
        },
      });
      await notify(tx, r.userId, "CERTIFICATE_ISSUED", `Sertifikat ${MEDAL_INFO[medal].label} ${run.competitionSubject.subject.name} siap diunduh.`);
    });
    issued++;
  }
  await db.$transaction((tx) =>
    writeAudit(tx, { actor, action: "CERTIFICATE.ISSUE", entityType: "competition_subjects", entityId: competitionSubjectId, after: { issued, skippedActive, skippedFree } }),
  );
  return { issued, skippedActive, skippedFree };
}

/** Verifikasi publik lewat QR (F-036). Hanya data minimum yang ditampilkan. */
export async function verifyCertificate(code: string) {
  if (!/^[\w-]{8,64}$/.test(code)) return null;
  const c = await db.certificate.findUnique({
    where: { verificationCode: code },
    include: {
      competition: { select: { name: true } },
      competitionSubject: { include: { subject: { select: { name: true } } } },
      rankingResult: { select: { rank: true, awardCategory: true, rankingRun: { select: { participantCount: true } } } },
    },
  });
  if (!c) return null;
  const medal = c.rankingResult ? resolveMedal(c.rankingResult.awardCategory, c.rankingResult.rank, c.rankingResult.rankingRun.participantCount) : null;
  return {
    valid: c.status === "ISSUED",
    status: c.status,
    number: c.certificateNumber,
    recipientName: c.recipientName,
    schoolName: c.schoolName,
    competition: c.competition.name,
    subject: c.competitionSubject?.subject.name ?? null,
    type: c.type,
    medal: medal ? MEDAL_INFO[medal].label : null,
    predikat: medal ? MEDAL_INFO[medal].predikat : null,
    nilai: medal ? MEDAL_INFO[medal].nilai : null,
    issuedAt: c.issuedAt,
    revokedReason: c.status === "REVOKED" ? c.revokedReason : null,
  };
}

export async function revokeCertificate(actor: Actor, id: string, reason: string) {
  if (reason.trim().length < 10) throw new AppError("VALIDATION", "Alasan minimal 10 karakter.");
  return db.$transaction(async (tx) => {
    const c = await tx.certificate.findUnique({ where: { id } });
    if (!c) throw notFound("Sertifikat");
    if (c.status === "REVOKED") throw invalidState("Sertifikat sudah dicabut.");
    const row = await tx.certificate.update({ where: { id }, data: { status: "REVOKED", revokedAt: new Date(), revokedReason: reason } });
    await writeAudit(tx, { actor, action: "CERTIFICATE.REVOKE", entityType: "certificates", entityId: id, before: { status: c.status }, after: { status: "REVOKED" }, reason });
    return row;
  });
}

/** Sertifikat milik peserta yang sedang login, satu kartu per mapel. Status PENDING tidak bisa diunduh. */
/** Sertifikat peserta hanya tersedia untuk sejumlah event terbaru. */
export const MAX_CERTIFICATE_EVENTS = 3;

/**
 * Event yang sertifikatnya masih aktif bagi peserta: N event terbaru berdasarkan tanggal selesai
 * (fallback tanggal mulai, lalu tanggal dibuat). Dihitung per peserta dari database.
 * Sertifikat di luar daftar ini tidak dihapus; hanya aksesnya yang kedaluwarsa.
 */
export async function activeCertificateCompetitionIds(userId: string) {
  const issued = await db.certificate.findMany({
    where: { userId, status: "ISSUED" },
    select: { competitionId: true, competition: { select: { eventEndAt: true, eventStartAt: true, createdAt: true } } },
  });
  const latest = new Map<string, number>();
  for (const c of issued) {
    const at = (c.competition.eventEndAt ?? c.competition.eventStartAt ?? c.competition.createdAt).getTime();
    latest.set(c.competitionId, Math.max(at, latest.get(c.competitionId) ?? 0));
  }
  return new Set([...latest].sort((a, b) => b[1] - a[1]).slice(0, MAX_CERTIFICATE_EVENTS).map(([id]) => id));
}

export async function listMyCertificates(userId: string) {
  const active = await activeCertificateCompetitionIds(userId);
  const found = await db.certificate.findMany({
    where: { userId, status: { in: ["ISSUED", "PENDING"] } },
    orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
    include: {
      competition: { select: { name: true } },
      competitionSubject: { include: { subject: { select: { name: true, educationLevel: { select: { name: true } } } } } },
      rankingResult: { select: { rank: true, awardCategory: true, rankingRun: { select: { participantCount: true } } } },
    },
  });
  const rows = found.filter((c) => c.status === "PENDING" || active.has(c.competitionId));
  return rows.map((c) => {
    const medal = c.rankingResult ? resolveMedal(c.rankingResult.awardCategory, c.rankingResult.rank, c.rankingResult.rankingRun.participantCount) : null;
    return {
      id: c.id,
      status: c.status,
      number: c.certificateNumber,
      verificationCode: c.verificationCode,
      recipientName: c.recipientName,
      schoolName: c.schoolName,
      event: c.competition.name,
      subject: c.competitionSubject?.subject.name ?? "-",
      level: c.competitionSubject?.subject.educationLevel.name ?? "-",
      medal,
      medalLabel: medal ? MEDAL_INFO[medal].label : "-",
      predikat: medal ? MEDAL_INFO[medal].predikat : "-",
      nilai: medal ? MEDAL_INFO[medal].nilai : "-",
      issuedAt: c.issuedAt,
      downloadCount: c.downloadCount,
    };
  });
}

/**
 * Data untuk membuat PDF. Hanya pemilik sertifikat dan hanya status ISSUED.
 * Selain pemilik, mengembalikan null (dianggap tidak ditemukan).
 */
export async function getOwnedCertificatePdfData(userId: string, id: string) {
  const c = await db.certificate.findFirst({
    where: { id, userId, status: "ISSUED" },
    include: {
      competition: { select: { name: true } },
      certificateTemplate: { select: { backgroundFileKey: true, layout: true } },
      competitionSubject: { include: { subject: { select: { name: true } } } },
      rankingResult: { select: { rank: true, awardCategory: true, rankingRun: { select: { participantCount: true } } } },
    },
  });
  if (!c) return null;
  // Di luar N event terbaru: sertifikat kedaluwarsa dan tidak boleh diunduh.
  if (!(await activeCertificateCompetitionIds(userId)).has(c.competitionId)) return null;
  const medal = c.rankingResult ? resolveMedal(c.rankingResult.awardCategory, c.rankingResult.rank, c.rankingResult.rankingRun.participantCount) : null;
  if (!medal) return null;
  return {
    number: c.certificateNumber,
    verificationCode: c.verificationCode,
    recipientName: c.recipientName,
    schoolName: c.schoolName,
    event: c.competition.name,
    subject: c.competitionSubject?.subject.name ?? "-",
    medal,
    medalLabel: MEDAL_INFO[medal].label,
    predikat: MEDAL_INFO[medal].predikat,
    nilai: MEDAL_INFO[medal].nilai,
    issuedAt: c.issuedAt!,
    template: c.certificateTemplate,
  };
}

/** Catat unduhan (dipanggil oleh route unduh PDF). */
export async function recordDownload(userId: string, id: string) {
  const owned = await db.certificate.findFirst({ where: { id, userId, status: "ISSUED" }, select: { competitionId: true } });
  if (!owned || !(await activeCertificateCompetitionIds(userId)).has(owned.competitionId)) throw notFound("Sertifikat");
  const res = await db.certificate.updateMany({ where: { id, userId, status: "ISSUED" }, data: { downloadCount: { increment: 1 } } });
  if (!res.count) throw notFound("Sertifikat");
}

/** Daftar sertifikat terbit untuk admin (read-only). */
export async function listIssuedCertificatesForAdmin(take = 200) {
  const rows = await db.certificate.findMany({
    orderBy: { issuedAt: "desc" },
    take,
    include: {
      user: { select: { email: true } },
      competition: { select: { name: true } },
      competitionSubject: { include: { subject: { select: { name: true } } } },
      rankingResult: { select: { rank: true, awardCategory: true, rankingRun: { select: { participantCount: true } } } },
    },
  });
  return rows.map((c) => {
    const medal = c.rankingResult ? resolveMedal(c.rankingResult.awardCategory, c.rankingResult.rank, c.rankingResult.rankingRun.participantCount) : null;
    return {
      id: c.id,
      number: c.certificateNumber,
      status: c.status,
      recipientName: c.recipientName,
      schoolName: c.schoolName,
      email: c.user.email,
      event: c.competition.name,
      subject: c.competitionSubject?.subject.name ?? "-",
      medal,
      predikat: medal ? MEDAL_INFO[medal].predikat : "-",
      nilai: medal ? MEDAL_INFO[medal].nilai : "-",
      issuedAt: c.issuedAt,
      downloadCount: c.downloadCount,
    };
  });
}
