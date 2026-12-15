import { STAFF_ROLES } from "@/server/auth/session";
import { db } from "@/server/db";
import { adminRoute } from "@/server/lib/admin-route";
import { get } from "@/server/lib/blob";
import { errorResponse, notFound } from "@/server/lib/errors";
import { isUploadedBackground } from "@/server/modules/certificates/render";
import { replaceBackground } from "@/server/modules/certificates/templates";
import { assertTemplateId, crossOriginResponse, readBackgroundFile, staffOrResponse } from "../../http";

export const runtime = "nodejs";

const IMAGE_TYPES = ["image/png", "image/jpeg"];

/** GET → gambar latar template (untuk pratinjau di panel admin). */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await staffOrResponse();
  if (auth.error) return auth.error;
  try {
    const id = assertTemplateId((await context.params).id);
    const t = await db.certificateTemplate.findUnique({ where: { id }, select: { backgroundFileKey: true } });
    if (!t || !isUploadedBackground(t.backgroundFileKey)) throw notFound("Gambar latar");
    const blob = await get(t.backgroundFileKey, { access: "private" }).catch(() => null);
    if (!blob || blob.statusCode !== 200 || !IMAGE_TYPES.includes(blob.blob.contentType ?? "")) throw notFound("Gambar latar");
    return new Response(blob.stream, {
      headers: { "Content-Type": blob.blob.contentType!, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** POST multipart { file } → ganti gambar latar (PNG/JPG maks. 4 MB). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const bad = crossOriginResponse(request);
  if (bad) return bad;
  return adminRoute(STAFF_ROLES, async (actor) => {
    const id = assertTemplateId((await context.params).id);
    const bytes = await readBackgroundFile(await request.formData().catch(() => null));
    return { template: await replaceBackground(actor, id, bytes) };
  });
}
