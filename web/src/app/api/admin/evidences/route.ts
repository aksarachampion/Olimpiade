import { NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorResponse } from "@/server/lib/errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const querySchema = z.object({
  status: z.enum(["SUBMITTED", "APPROVED", "REJECTED"]).optional(),
  competitionId: z.string().uuid().optional(),
  requirementId: z.string().uuid().optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export async function GET(request: NextRequest) {
  const actor = await getCurrentActor();
  if (!actor) {
    return Response.json(
      { error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } },
      { status: 401 },
    );
  }
  if (!STAFF_ROLES.includes(actor.role)) {
    return Response.json(
      { error: { code: "FORBIDDEN", message: "Akses khusus admin." } },
      { status: 403 },
    );
  }

  try {
    const filters = querySchema.parse(Object.fromEntries(request.nextUrl.searchParams.entries()));
    const where = {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.requirementId ? { freeRequirementId: filters.requirementId } : {}),
      // Bukti dari pendaftaran yang dibatalkan/dibuat ulang sebagai VIP tidak perlu ditinjau lagi.
      registration: {
        registrationType: "FREE" as const,
        status: { not: "CANCELLED" as const },
        ...(filters.competitionId ? { competitionId: filters.competitionId } : {}),
      },
      ...(filters.q
        ? {
            OR: [
              { registration: { fullNameSnapshot: { contains: filters.q, mode: "insensitive" as const } } },
              { registration: { user: { email: { contains: filters.q, mode: "insensitive" as const } } } },
              { freeRequirement: { title: { contains: filters.q, mode: "insensitive" as const } } },
              // registrationId bertipe UUID: kata kunci biasa membuat query gagal (500).
              ...(UUID.test(filters.q) ? [{ registrationId: filters.q }] : []),
            ],
          }
        : {}),
    };
    const [total, evidences, requirements, competitions] = await db.$transaction([
      db.registrationRequirementSubmission.count({ where }),
      db.registrationRequirementSubmission.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
        include: {
          freeRequirement: true,
          history: {
            orderBy: { createdAt: "asc" },
            include: { actor: { select: { id: true, name: true, email: true, role: true } } },
          },
          registration: {
            select: {
              id: true,
              status: true,
              registrationType: true,
              fullNameSnapshot: true,
              competition: { select: { id: true, name: true } },
              user: { select: { id: true, email: true } },
            },
          },
        },
      }),
      db.freeRequirement.findMany({
        where: { isActive: true, isRequired: true },
        orderBy: [{ competition: { name: "asc" } }, { sortOrder: "asc" }],
        select: { id: true, title: true, competitionId: true, competition: { select: { name: true } } },
      }),
      db.competition.findMany({
        where: { registrations: { some: { submissions: { some: {} } } } },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
    ]);
    return Response.json({ total, page: filters.page, pageSize: filters.pageSize, evidences, requirements, competitions });
  } catch (error) {
    return errorResponse(error);
  }
}
