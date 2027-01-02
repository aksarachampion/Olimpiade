import { z } from "zod";
import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorResponse, notFound } from "@/server/lib/errors";
import { jsonSafe } from "@/server/lib/json-safe";
import { deleteCompetition, saveCompetition } from "@/server/modules/competitions/service";

const schema = z.object({
  name: z.string().trim().min(3).max(150),
  description: z.string().trim().max(5000),
  registrationOpenAt: z.string().datetime(),
  registrationCloseAt: z.string().datetime(),
  eventStartAt: z.string().datetime(),
  eventEndAt: z.string().datetime(),
  groupLink: z.string().trim().max(2048).optional().default(""),
  vipPrice: z.coerce.bigint().min(BigInt(0)),
  maxSubjectsFree: z.number().int().min(5).max(20),
  maxSubjectsVip: z.number().int().min(1).max(20),
  eventType: z.enum(["REGULER", "TRY_OUT"]).optional(),
  scoringMethod: z.enum(["WEIGHTED", "IRT_2PL"]).optional(),
  tryoutPackageId: z.string().uuid().nullish(),
});

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });
  try {
    const { id } = await context.params;
    const input = schema.parse(await request.json());
    const current = await db.competition.findUnique({ where: { id } });
    if (!current) throw notFound("Event");
    const competition = await saveCompetition(actor, {
      ...input,
      slug: current.slug,
      vipIncludedSubjects: current.vipIncludedSubjects,
      vipExtraSubjectPrice: current.vipExtraSubjectPrice,
      freeRegistrationMode: current.freeRegistrationMode,
      freeRegistrationEnabled: current.freeRegistrationEnabled,
      vipRegistrationEnabled: current.vipRegistrationEnabled,
      paymentExpiryMinutes: current.paymentExpiryMinutes,
      ...(current.resultAnnounceAt ? { resultAnnounceAt: current.resultAnnounceAt } : {}),
      ...(current.termsText ? { termsText: current.termsText } : {}),
      ...(current.guidebookFileKey ? { guidebookFileKey: current.guidebookFileKey } : {}),
    }, id);
    return Response.json(jsonSafe({ competition }));
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (actor.role !== "SUPER_ADMIN") return Response.json({ error: { code: "FORBIDDEN", message: "Hanya Super Admin yang dapat menghapus event." } }, { status: 403 });
  try {
    const { id } = await context.params;
    return Response.json(await deleteCompetition(actor, id));
  } catch (error) { return errorResponse(error); }
}
