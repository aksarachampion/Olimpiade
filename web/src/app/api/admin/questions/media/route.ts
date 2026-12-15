import { getCurrentActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { QUESTION_ROLES } from "@/server/modules/questions/admin";
import { mutationRoute } from "@/server/modules/questions/http";
import { deleteQuestionMedia, streamQuestionMedia, uploadQuestionMedia } from "@/server/modules/questions/media";

export const runtime = "nodejs";

const keyOf = (request: Request) => new URL(request.url).searchParams.get("key") ?? "";

/** Pratinjau gambar soal untuk staf (?key=question-media/...). */
export async function GET(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!QUESTION_ROLES.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Anda tidak memiliki akses untuk tindakan ini." } }, { status: 403 });
  try {
    return await streamQuestionMedia(request, keyOf(request));
  } catch (error) {
    return errorResponse(error);
  }
}

/** Unggah gambar soal (multipart: file, questionId opsional). PNG/JPG/WebP ≤ 2 MB. */
export async function POST(request: Request) {
  return mutationRoute(request, QUESTION_ROLES, async (actor) => uploadQuestionMedia(actor, await request.formData().catch(() => null)), 201);
}

/** Hapus berkas gambar yang belum/tidak lagi dipakai soal mana pun (?key=...). */
export async function DELETE(request: Request) {
  return mutationRoute(request, QUESTION_ROLES, (actor) => deleteQuestionMedia(actor, keyOf(request)));
}
