import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { csvDate, type CsvCell } from "@/server/lib/csv";
import { AppError } from "@/server/lib/errors";

/** UI-ADM-19 Laporan & Ekspor — ringkasan per event + ekspor CSV dari data server. */

export const reportFilterSchema = z.object({
  competitionId: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined)
    .pipe(z.string().uuid("Event tidak valid").optional()),
});

async function ensureCompetition(competitionId?: string) {
  if (!competitionId) return null;
  const c = await db.competition.findUnique({ where: { id: competitionId }, select: { id: true, name: true, slug: true } });
  if (!c) throw new AppError("NOT_FOUND", "Event tidak ditemukan.");
  return c;
}

/** Jumlah ranking yang sudah diterbitkan (syarat ekspor hasil). */
function publishedRankingCount(competitionId?: string) {
  return db.rankingRun.count({
    where: { status: "PUBLISHED", ...(competitionId ? { competitionSubject: { competitionId } } : {}) },
  });
}

export async function getEventReport(raw: unknown) {
  const { competitionId } = reportFilterSchema.parse(raw);
  const competition = await ensureCompetition(competitionId);
  const regWhere: Prisma.RegistrationWhereInput = competitionId ? { competitionId } : {};
  const compFilter = competitionId ? Prisma.sql`WHERE competition_id = ${competitionId}::uuid` : Prisma.empty;

  const [
    competitions,
    accountTotal,
    uniqueRows,
    byTypeStatus,
    byLevel,
    paid,
    paidByPurpose,
    pendingVerification,
    pendingPayment,
    pendingReview,
    expiryCases,
    subjects,
    subjectActive,
    subjectAll,
    rankingPublished,
  ] = await Promise.all([
    db.competition.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, name: true, status: true } }),
    db.user.count({ where: { role: "PARTICIPANT", anonymizedAt: null } }),
    db.$queryRaw<{ all: number; active: number }[]>`
      SELECT COUNT(DISTINCT user_id)::int AS "all",
             COUNT(DISTINCT user_id) FILTER (WHERE status = 'ACTIVE')::int AS "active"
      FROM registrations ${compFilter}`,
    db.registration.groupBy({ by: ["registrationType", "status"], where: regWhere, orderBy: { registrationType: "asc" }, _count: { _all: true } }),
    db.registration.groupBy({ by: ["educationLevelId", "registrationType"], where: { ...regWhere, status: "ACTIVE" }, orderBy: { educationLevelId: "asc" }, _count: { _all: true } }),
    db.payment.aggregate({ where: { status: "PAID", registration: regWhere }, _sum: { amount: true, feeAmount: true }, _count: { _all: true } }),
    db.payment.groupBy({ by: ["purpose"], where: { status: "PAID", registration: regWhere }, orderBy: { purpose: "asc" }, _sum: { amount: true }, _count: { _all: true } }),
    db.payment.aggregate({ where: { status: "PENDING_VERIFICATION", registration: regWhere }, _sum: { amount: true }, _count: { _all: true } }),
    db.payment.count({ where: { status: { in: ["PENDING", "PROCESSING"] }, registration: regWhere } }),
    db.registration.count({ where: { ...regWhere, status: "PENDING_REVIEW" } }),
    db.paymentExpiryCase.count({ where: { status: "AWAITING_REVIEW", payment: { registration: regWhere } } }),
    db.competitionSubject.findMany({
      where: competitionId ? { competitionId } : {},
      select: {
        id: true,
        status: true,
        windowStartAt: true,
        competition: { select: { name: true } },
        subject: { select: { name: true, educationLevel: { select: { name: true, sortOrder: true } } } },
      },
    }),
    db.registrationSubject.groupBy({
      by: ["competitionSubjectId"],
      where: { registration: { ...regWhere, status: "ACTIVE" } },
      orderBy: { competitionSubjectId: "asc" },
      _count: { _all: true },
    }),
    db.registrationSubject.groupBy({
      by: ["competitionSubjectId"],
      where: { registration: { ...regWhere, status: { notIn: ["CANCELLED", "REJECTED"] } } },
      orderBy: { competitionSubjectId: "asc" },
      _count: { _all: true },
    }),
    publishedRankingCount(competitionId),
  ]);

  const levelIds = [...new Set(byLevel.map((l) => l.educationLevelId))];
  const levels = await db.educationLevel.findMany({ where: { id: { in: levelIds } }, select: { id: true, name: true, sortOrder: true } });
  const levelMap = new Map(levels.map((l) => [l.id, l]));
  const perLevel = new Map<string, { level: string; sortOrder: number; free: number; vip: number }>();
  for (const g of byLevel) {
    const lv = levelMap.get(g.educationLevelId);
    const row = perLevel.get(g.educationLevelId) ?? { level: lv?.name ?? "—", sortOrder: lv?.sortOrder ?? 999, free: 0, vip: 0 };
    if (g.registrationType === "VIP") row.vip += g._count._all;
    else row.free += g._count._all;
    perLevel.set(g.educationLevelId, row);
  }

  const activeMap = new Map(subjectActive.map((s) => [s.competitionSubjectId, s._count._all]));
  const allMap = new Map(subjectAll.map((s) => [s.competitionSubjectId, s._count._all]));
  const subjectRows = subjects
    .map((cs) => ({
      id: cs.id,
      event: cs.competition.name,
      subject: cs.subject.name,
      level: cs.subject.educationLevel.name,
      levelOrder: cs.subject.educationLevel.sortOrder,
      status: cs.status,
      windowStartAt: cs.windowStartAt.toISOString(),
      active: activeMap.get(cs.id) ?? 0,
      registered: allMap.get(cs.id) ?? 0,
    }))
    .sort((a, b) => a.event.localeCompare(b.event, "id") || a.levelOrder - b.levelOrder || a.subject.localeCompare(b.subject, "id"));

  const registrations = byTypeStatus.map((g) => ({ type: g.registrationType, status: g.status, count: g._count._all }));
  const unique = uniqueRows[0] ?? { all: 0, active: 0 };

  return {
    competition,
    competitions,
    participants: { accounts: accountTotal, registered: Number(unique.all), active: Number(unique.active) },
    registrations,
    perLevel: [...perLevel.values()].sort((a, b) => a.sortOrder - b.sortOrder).map(({ level, free, vip }) => ({ level, free, vip })),
    revenue: {
      paidAmount: paid._sum.amount ?? BigInt(0),
      feeAmount: paid._sum.feeAmount ?? BigInt(0),
      paidCount: paid._count._all,
      byPurpose: paidByPurpose.map((p) => ({ purpose: p.purpose, amount: p._sum.amount ?? BigInt(0), count: p._count._all })),
    },
    pending: {
      paymentVerification: pendingVerification._count._all,
      paymentVerificationAmount: pendingVerification._sum.amount ?? BigInt(0),
      paymentUnpaid: pendingPayment,
      registrationReview: pendingReview,
      expiryCases,
    },
    subjects: subjectRows.map((s) => ({
      id: s.id,
      event: s.event,
      subject: s.subject,
      level: s.level,
      status: s.status,
      windowStartAt: s.windowStartAt,
      active: s.active,
      registered: s.registered,
    })),
    exports: { resultsAvailable: rankingPublished > 0, publishedRankings: rankingPublished },
  };
}

/* ------------------------------------------------------------------ */
/* Ekspor CSV                                                          */
/* ------------------------------------------------------------------ */

export const EXPORT_KINDS = ["peserta", "pendaftaran", "pembayaran", "hasil"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

const TYPE_LABEL: Record<string, string> = { FREE: "Gratis", VIP: "VIP" };
const REG_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draf",
  AWAITING_PAYMENT: "Menunggu bayar",
  PENDING_REVIEW: "Menunggu tinjauan",
  ACTIVE: "Aktif",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
};
const PAY_STATUS_LABEL: Record<string, string> = {
  PENDING: "Menunggu",
  PROCESSING: "Diproses",
  PENDING_VERIFICATION: "Menunggu verifikasi",
  REJECTED: "Ditolak",
  PAID: "Lunas",
  FAILED: "Gagal",
  EXPIRED: "Kedaluwarsa",
  CANCELLED: "Dibatalkan",
};
const USER_STATUS_LABEL: Record<string, string> = {
  PENDING_VERIFICATION: "Belum verifikasi",
  ACTIVE: "Aktif",
  SUSPENDED: "Ditangguhkan",
  DEACTIVATED: "Nonaktif",
};
const label = (map: Record<string, string>, v: string) => map[v] ?? v;

type ExportResult = { filename: string; headers: string[]; rows: CsvCell[][] };

async function exportPeserta(competitionId?: string): Promise<Omit<ExportResult, "filename">> {
  const users = await db.user.findMany({
    where: { role: "PARTICIPANT", anonymizedAt: null, ...(competitionId ? { registrations: { some: { competitionId } } } : {}) },
    orderBy: { createdAt: "asc" },
    select: {
      name: true,
      email: true,
      status: true,
      emailVerifiedAt: true,
      createdAt: true,
      lastLoginAt: true,
      profile: {
        select: { fullName: true, whatsappNumber: true, schoolName: true, grade: true, address: true, educationLevel: { select: { name: true } } },
      },
      registrations: {
        where: competitionId ? { competitionId } : {},
        select: { registrationType: true, status: true, competition: { select: { name: true } } },
      },
    },
  });
  return {
    headers: ["Nama lengkap", "Email", "WhatsApp", "Sekolah", "Jenjang", "Kelas", "Alamat", "Status akun", "Email terverifikasi", "Terdaftar sejak", "Login terakhir", "Pendaftaran event"],
    rows: users.map((u) => [
      u.profile?.fullName ?? u.name,
      u.email,
      u.profile?.whatsappNumber,
      u.profile?.schoolName,
      u.profile?.educationLevel?.name,
      u.profile?.grade,
      u.profile?.address,
      label(USER_STATUS_LABEL, u.status),
      Boolean(u.emailVerifiedAt),
      csvDate(u.createdAt),
      csvDate(u.lastLoginAt),
      u.registrations.map((r) => `${r.competition.name} (${label(TYPE_LABEL, r.registrationType)}, ${label(REG_STATUS_LABEL, r.status)})`).join("; "),
    ]),
  };
}

async function exportPendaftaran(competitionId?: string): Promise<Omit<ExportResult, "filename">> {
  const regs = await db.registration.findMany({
    where: competitionId ? { competitionId } : {},
    orderBy: [{ competitionId: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      fullNameSnapshot: true,
      schoolNameSnapshot: true,
      registrationType: true,
      status: true,
      priceAmount: true,
      submittedAt: true,
      activatedAt: true,
      createdAt: true,
      kisiGrantedAt: true,
      reviewNote: true,
      user: { select: { email: true, profile: { select: { whatsappNumber: true } } } },
      competition: { select: { name: true } },
      educationLevel: { select: { name: true } },
      subjects: { select: { competitionSubject: { select: { subject: { select: { name: true, sortOrder: true } } } } } },
    },
  });
  return {
    headers: ["ID pendaftaran", "Event", "Nama", "Email", "WhatsApp", "Sekolah", "Jenjang", "Jalur", "Status", "Jumlah mapel", "Mapel", "Harga (Rp)", "Kisi-kisi gratis", "Dibuat", "Diajukan", "Aktif sejak", "Catatan tinjauan"],
    rows: regs.map((r) => {
      const subjects = r.subjects.map((s) => s.competitionSubject.subject).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "id"));
      return [
        r.id,
        r.competition.name,
        r.fullNameSnapshot,
        r.user.email,
        r.user.profile?.whatsappNumber,
        r.schoolNameSnapshot,
        r.educationLevel.name,
        label(TYPE_LABEL, r.registrationType),
        label(REG_STATUS_LABEL, r.status),
        subjects.length,
        subjects.map((s) => s.name).join("; "),
        r.priceAmount,
        Boolean(r.kisiGrantedAt),
        csvDate(r.createdAt),
        csvDate(r.submittedAt),
        csvDate(r.activatedAt),
        r.reviewNote,
      ];
    }),
  };
}

async function exportPembayaran(competitionId?: string): Promise<Omit<ExportResult, "filename">> {
  const payments = await db.payment.findMany({
    where: competitionId ? { registration: { competitionId } } : {},
    orderBy: { createdAt: "asc" },
    select: {
      invoiceNumber: true,
      reference: true,
      provider: true,
      purpose: true,
      amount: true,
      feeAmount: true,
      status: true,
      verificationMethod: true,
      createdAt: true,
      paidAt: true,
      expiresAt: true,
      failureReason: true,
      verifiedBy: { select: { name: true } },
      registration: {
        select: { fullNameSnapshot: true, registrationType: true, user: { select: { email: true } }, competition: { select: { name: true } } },
      },
    },
  });
  return {
    headers: ["No. invoice", "Referensi", "Event", "Nama", "Email", "Tujuan", "Jumlah (Rp)", "Biaya layanan (Rp)", "Status", "Metode verifikasi", "Diverifikasi oleh", "Penyedia", "Dibuat", "Dibayar", "Kedaluwarsa", "Keterangan"],
    rows: payments.map((p) => [
      p.invoiceNumber,
      p.reference,
      p.registration.competition.name,
      p.registration.fullNameSnapshot,
      p.registration.user.email,
      p.purpose === "SUBJECT_ADDON" ? "Tambah mapel" : p.purpose === "EVALUATION_ACCESS" ? "Akses evaluasi" : "Pendaftaran VIP",
      p.amount,
      p.feeAmount,
      label(PAY_STATUS_LABEL, p.status),
      p.verificationMethod,
      p.verifiedBy?.name,
      p.provider,
      csvDate(p.createdAt),
      csvDate(p.paidAt),
      csvDate(p.expiresAt),
      p.failureReason,
    ]),
  };
}

async function exportHasil(competitionId?: string): Promise<Omit<ExportResult, "filename">> {
  if ((await publishedRankingCount(competitionId)) === 0) {
    throw new AppError("INVALID_STATE", "Belum ada ranking yang diterbitkan untuk filter ini, jadi hasil belum bisa diekspor.");
  }
  const runs = await db.rankingRun.findMany({
    where: { status: "PUBLISHED", ...(competitionId ? { competitionSubject: { competitionId } } : {}) },
    orderBy: { publishedAt: "asc" },
    select: {
      scope: true,
      version: true,
      publishedAt: true,
      competitionSubject: {
        select: {
          competition: { select: { name: true } },
          subject: { select: { name: true, educationLevel: { select: { name: true } } } },
        },
      },
      results: {
        orderBy: { rank: "asc" },
        select: {
          rank: true,
          totalPoints: true,
          durationMs: true,
          isTied: true,
          awardCategory: true,
          user: { select: { name: true, email: true, profile: { select: { fullName: true, schoolName: true } } } },
          examResult: { select: { maxPoints: true, correctCount: true, wrongCount: true, blankCount: true } },
        },
      },
    },
  });
  const rows: CsvCell[][] = [];
  for (const run of runs) {
    const cs = run.competitionSubject;
    for (const r of run.results) {
      rows.push([
        cs.competition.name,
        cs.subject.name,
        cs.subject.educationLevel.name,
        run.scope === "PER_LEVEL" ? "Per jenjang" : "Per mapel",
        run.version,
        r.rank,
        r.isTied,
        r.user.profile?.fullName ?? r.user.name,
        r.user.email,
        r.user.profile?.schoolName,
        r.totalPoints,
        r.examResult.maxPoints,
        r.examResult.correctCount,
        r.examResult.wrongCount,
        r.examResult.blankCount,
        Math.round(Number(r.durationMs) / 1000),
        r.awardCategory,
        csvDate(run.publishedAt),
      ]);
    }
  }
  return {
    headers: ["Event", "Mapel", "Jenjang", "Cakupan", "Versi ranking", "Peringkat", "Seri", "Nama", "Email", "Sekolah", "Skor", "Skor maksimal", "Benar", "Salah", "Kosong", "Durasi (detik)", "Kategori penghargaan", "Diterbitkan"],
    rows,
  };
}

const BUILDERS: Record<ExportKind, (competitionId?: string) => Promise<Omit<ExportResult, "filename">>> = {
  peserta: exportPeserta,
  pendaftaran: exportPendaftaran,
  pembayaran: exportPembayaran,
  hasil: exportHasil,
};

/** Bangun isi ekspor + catat ke audit log (ekspor data pribadi peserta). */
export async function buildExport(actor: Actor, kind: string, raw: unknown): Promise<ExportResult> {
  if (!(EXPORT_KINDS as readonly string[]).includes(kind)) throw new AppError("NOT_FOUND", "Jenis ekspor tidak dikenal.");
  const { competitionId } = reportFilterSchema.parse(raw);
  const competition = await ensureCompetition(competitionId);
  const data = await BUILDERS[kind as ExportKind](competitionId);
  const stamp = csvDate(new Date(), false);
  await writeAudit(db, {
    actor,
    action: "REPORT.EXPORT",
    entityType: "report_export",
    entityId: kind,
    after: { kind, competitionId: competitionId ?? null, rows: data.rows.length },
  });
  return { ...data, filename: `${kind}-${competition?.slug ?? "semua-event"}-${stamp}` };
}
