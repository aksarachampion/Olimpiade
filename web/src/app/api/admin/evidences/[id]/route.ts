import { getCurrentActor, STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!STAFF_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Akses khusus admin." } }, { status: 403 });

  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return Response.json({ error: { code: "NOT_FOUND", message: "Bukti tidak ditemukan." } }, { status: 404 });
  const submission = await db.registrationRequirementSubmission.findUnique({
    where: { id },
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
          schoolNameSnapshot: true,
          submittedAt: true,
          competition: { select: { id: true, name: true } },
          user: {
            select: {
              id: true,
              email: true,
              profile: { select: { whatsappNumber: true, schoolName: true, educationLevel: { select: { name: true } } } },
            },
          },
        },
      },
    },
  });
  if (!submission) return Response.json({ error: { code: "NOT_FOUND", message: "Bukti tidak ditemukan." } }, { status: 404 });

  const files = submission.fileKeys.length ? submission.fileKeys : submission.fileKey ? [submission.fileKey] : [];
  return Response.json({
    evidence: {
      id: submission.id,
      title: submission.freeRequirement.title,
      description: submission.freeRequirement.description,
      minFiles: submission.freeRequirement.minFiles,
      status: submission.status,
      reviewNote: submission.reviewNote,
      reviewedAt: submission.reviewedAt,
      registration: submission.registration,
      fileCount: files.length,
      fileIndexes: files.map((_, index) => index),
      history: submission.history.map((item) => ({
        id: item.id,
        action: item.action,
        previousStatus: item.previousStatus,
        status: item.status,
        note: item.note,
        fileCount: item.fileKeys.length,
        createdAt: item.createdAt,
        actor: item.actor,
      })),
    },
  });
}
