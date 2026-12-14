import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { excludeDemoCompetitions } from "@/lib/demo-event";
import { hasTwibbonFrame } from "@/server/modules/registrations/twibbon-frame";
import { head } from "@/server/lib/blob";

/** Info file buku panduan (ukuran, waktu unggah); `missing` bila kunci tersimpan tetapi file hilang dari penyimpanan. */
async function guidebookInfo(key: string | null) {
  if (!key) return null;
  try {
    const blob = await head(key);
    return { size: blob.size, uploadedAt: blob.uploadedAt.toISOString(), missing: false };
  } catch {
    return { size: null, uploadedAt: null, missing: true };
  }
}

/** Data halaman Jalur Gratis & VIP: event, harga, syarat Gratis, bingkai twibbon, buku panduan, dan jumlah pendaftar per jalur. */
export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  const competitions = await db.competition.findMany({
    where: { ...excludeDemoCompetitions, status: { not: "ARCHIVED" } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, name: true, status: true, updatedAt: true, guidebookFileKey: true,
      freeRegistrationEnabled: true, vipRegistrationEnabled: true,
      vipPrice: true, vipIncludedSubjects: true, vipExtraSubjectPrice: true, maxSubjectsFree: true, maxSubjectsVip: true,
      freeRequirements: { where: { isActive: true, isRequired: true }, orderBy: { sortOrder: "asc" }, select: { id: true, title: true, description: true, minFiles: true, sortOrder: true, actionUrl: true, actionLabel: true } },
    },
  });
  const counts = await db.registration.groupBy({
    by: ["competitionId", "registrationType", "status"],
    where: { competitionId: { in: competitions.map((c) => c.id) }, status: { not: "CANCELLED" } },
    _count: { _all: true },
  });
  const rows = await Promise.all(competitions.map(async ({ guidebookFileKey, ...c }) => {
    const mine = counts.filter((row) => row.competitionId === c.id);
    const sum = (type: "FREE" | "VIP", active?: boolean) => mine.filter((row) => row.registrationType === type && (active === undefined || (row.status === "ACTIVE") === active)).reduce((total, row) => total + row._count._all, 0);
    return {
      ...c,
      vipPrice: Number(c.vipPrice),
      vipExtraSubjectPrice: Number(c.vipExtraSubjectPrice),
      hasTwibbonFrame: await hasTwibbonFrame(c.id),
      guidebook: await guidebookInfo(guidebookFileKey),
      stats: { free: sum("FREE"), freeActive: sum("FREE", true), vip: sum("VIP"), vipActive: sum("VIP", true) },
    };
  }));
  return Response.json({ competitions: rows });
}
