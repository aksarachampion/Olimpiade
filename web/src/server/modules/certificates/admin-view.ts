import "server-only";
import { db } from "@/server/db";
import { MEDAL_INFO, resolveMedal } from "@/lib/medal";
import { listCompetitionsForAdmin } from "@/server/modules/scoring/admin-view";

/**
 * Read model sertifikat untuk panel admin (UI-ADM-14). Penerbitan lewat
 * POST /api/admin/ranking (action "issue"), pencabutan lewat certificates/service.ts.
 * Template hanya dibaca (backend belum menyediakan pengelolaan template).
 */

export async function getCertificateOverview(competitionId?: string) {
  const [competitions, subjects] = await Promise.all([
    listCompetitionsForAdmin(),
    db.competitionSubject.findMany({
      where: { ...(competitionId ? { competitionId } : {}), rankingRuns: { some: {} } },
      orderBy: [{ windowStartAt: "asc" }],
      select: {
        id: true,
        competition: { select: { id: true, name: true } },
        subject: { select: { name: true, educationLevel: { select: { name: true } } } },
        rankingRuns: {
          where: { status: "PUBLISHED" },
          take: 1,
          select: { id: true, version: true, participantCount: true, publishedAt: true, results: { select: { userId: true } } },
        },
      },
    }),
  ]);
  const ids = subjects.map((s) => s.id);
  const competitionIds = [...new Set(subjects.map((s) => s.competition.id).concat(competitionId ? [competitionId] : []))];
  const [certs, templates] = await Promise.all([
    db.certificate.findMany({
      where: { competitionSubjectId: { in: ids } },
      select: { competitionSubjectId: true, userId: true, status: true, rankingResult: { select: { rankingRunId: true } } },
    }),
    db.certificateTemplate.findMany({
      where: { competitionId: { in: competitionIds } },
      orderBy: [{ type: "asc" }, { createdAt: "asc" }],
      select: { id: true, competitionId: true, type: true, name: true, backgroundFileKey: true, isActive: true, updatedAt: true },
    }),
  ]);

  return {
    competitions,
    templates,
    subjects: subjects.map((s) => {
      const run = s.rankingRuns[0] ?? null;
      const mine = certs.filter((c) => c.competitionSubjectId === s.id);
      const activeUsers = new Set(mine.filter((c) => c.status !== "REVOKED").map((c) => c.userId));
      const eligible = run?.results.length ?? 0;
      const missing = run ? run.results.filter((r) => !activeUsers.has(r.userId)).length : 0;
      const hasParticipationTemplate = templates.some((t) => t.competitionId === s.competition.id && t.type === "PARTICIPATION" && t.isActive);
      return {
        id: s.id,
        eventId: s.competition.id,
        event: s.competition.name,
        subject: s.subject.name,
        level: s.subject.educationLevel.name,
        publishedRun: run ? { id: run.id, version: run.version, participantCount: run.participantCount, publishedAt: run.publishedAt } : null,
        counts: {
          eligible,
          issued: mine.filter((c) => c.status === "ISSUED").length,
          pending: mine.filter((c) => c.status === "PENDING" || c.status === "FAILED").length,
          revoked: mine.filter((c) => c.status === "REVOKED").length,
          missing,
          /** Sertifikat aktif yang berasal dari run lama (sebelum ranking dipublikasikan ulang). */
          fromOldRun: run ? mine.filter((c) => c.status !== "REVOKED" && c.rankingResult && c.rankingResult.rankingRunId !== run.id).length : 0,
        },
        hasParticipationTemplate,
      };
    }),
  };
}

export async function listSubjectCertificates(competitionSubjectId: string) {
  const rows = await db.certificate.findMany({
    where: { competitionSubjectId },
    orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      certificateNumber: true,
      verificationCode: true,
      status: true,
      type: true,
      recipientName: true,
      schoolName: true,
      issuedAt: true,
      revokedAt: true,
      revokedReason: true,
      downloadCount: true,
      user: { select: { email: true } },
      certificateTemplate: { select: { name: true } },
      rankingResult: { select: { rank: true, awardCategory: true, rankingRun: { select: { version: true, status: true, participantCount: true } } } },
    },
  });
  return rows.map((c) => {
    const rr = c.rankingResult;
    const medal = rr ? resolveMedal(rr.awardCategory, rr.rank, rr.rankingRun.participantCount) : null;
    return {
      id: c.id,
      number: c.certificateNumber,
      verificationCode: c.verificationCode,
      status: c.status,
      type: c.type,
      name: c.recipientName,
      school: c.schoolName,
      email: c.user.email,
      template: c.certificateTemplate.name,
      rank: rr?.rank ?? null,
      medal,
      medalLabel: medal ? MEDAL_INFO[medal].label : "-",
      runVersion: rr?.rankingRun.version ?? null,
      fromOldRun: !!rr && rr.rankingRun.status !== "PUBLISHED",
      issuedAt: c.issuedAt,
      revokedAt: c.revokedAt,
      revokedReason: c.revokedReason,
      downloadCount: c.downloadCount,
    };
  });
}
