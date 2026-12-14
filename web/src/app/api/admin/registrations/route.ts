import { NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorResponse } from "@/server/lib/errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const querySchema = z.object({ type: z.enum(["FREE", "VIP"]), q: z.string().trim().max(100).optional() });

export async function GET(request: NextRequest) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  try {
    const filter = querySchema.parse(Object.fromEntries(request.nextUrl.searchParams.entries()));
    const queueWhere = {
      registrationType: filter.type,
      ...(filter.type === "FREE" ? { status: "PENDING_REVIEW" as const } : {
        status: "AWAITING_PAYMENT" as const,
        payments: { some: { purpose: "REGISTRATION" as const, status: "PENDING_VERIFICATION" as const, manualProofFileKey: { not: null }, manualProofUploadedAt: { not: null } } },
      }),
    };
    const where = {
      ...queueWhere,
      ...(filter.q ? { OR: [
        { fullNameSnapshot: { contains: filter.q, mode: "insensitive" as const } },
        { schoolNameSnapshot: { contains: filter.q, mode: "insensitive" as const } },
        { user: { email: { contains: filter.q, mode: "insensitive" as const } } },
        // Kolom id bertipe UUID: kata kunci biasa membuat query gagal (500), jadi hanya dicocokkan bila formatnya UUID.
        ...(UUID.test(filter.q) ? [{ id: filter.q }] : []),
      ] } : {}),
    };
    const [total, pendingCount, registrations] = await db.$transaction([
      db.registration.count({ where }),
      db.registration.count({ where: queueWhere }),
      db.registration.findMany({
        where, orderBy: { submittedAt: "asc" }, take: 500,
        include: {
          user: { select: { email: true, profile: { select: { whatsappNumber: true, schoolName: true, educationLevel: { select: { name: true } } } } } },
          competition: { select: { id: true, name: true } },
          educationLevel: { select: { name: true } },
          subjects: { include: { competitionSubject: { include: { subject: { select: { name: true } } } } }, orderBy: { createdAt: "asc" } },
          submissions: { include: { freeRequirement: { select: { title: true, sortOrder: true, minFiles: true } } }, orderBy: { freeRequirement: { sortOrder: "asc" } } },
          payments: { where: { purpose: "REGISTRATION", status: "PENDING_VERIFICATION", manualProofFileKey: { not: null } }, orderBy: { createdAt: "desc" }, take: 1 },
        },
      }),
    ]);
    const rows = registrations.map((registration) => ({
      id: registration.id, type: registration.registrationType, status: registration.status,
      name: registration.fullNameSnapshot, email: registration.user.email,
      whatsapp: registration.user.profile?.whatsappNumber ?? null,
      school: registration.schoolNameSnapshot, educationLevel: registration.educationLevel.name,
      competitionId: registration.competitionId, competitionName: registration.competition.name,
      subjects: registration.subjects.map((item) => item.competitionSubject.subject.name),
      subjectCount: registration.subjects.length, submittedAt: registration.submittedAt,
      priceAmount: registration.priceAmount.toString(),
      submissions: registration.submissions.map((item) => ({ id: item.id, title: item.freeRequirement.title, sortOrder: item.freeRequirement.sortOrder, minFiles: item.freeRequirement.minFiles, fileCount: item.fileKeys.length || (item.fileKey ? 1 : 0), valueText: item.valueText, status: item.status, reviewNote: item.reviewNote, reviewedAt: item.reviewedAt })),
      payment: registration.payments[0] ? { id: registration.payments[0].id, reference: registration.payments[0].reference, invoiceNumber: registration.payments[0].invoiceNumber, amount: registration.payments[0].amount.toString(), status: registration.payments[0].status, submittedAt: registration.payments[0].manualProofUploadedAt, proofUrl: `/api/payments/${registration.payments[0].id}/proof` } : null,
    }));
    return Response.json({ rows, total, pendingCount, truncated: total > rows.length });
  } catch (error) { return errorResponse(error); }
}
