import { pdfResponse } from "@/server/demo/simple-pdf";
import { errorResponse } from "@/server/lib/errors";
import { previewTemplate } from "@/server/modules/certificates/templates";
import { assertTemplateId, crossOriginResponse, staffOrResponse } from "../../http";

export const runtime = "nodejs";

/**
 * POST { layout? } → PDF contoh berdata dummy dari pembuat PDF yang sama dengan unduhan peserta.
 * `layout` opsional: pratinjau perubahan yang belum disimpan. Tidak mengubah data.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const bad = crossOriginResponse(request);
  if (bad) return bad;
  const auth = await staffOrResponse();
  if (auth.error) return auth.error;
  try {
    const id = assertTemplateId((await context.params).id);
    const body = (await request.json().catch(() => ({}))) as { layout?: unknown };
    const { buffer, usedTemplate } = await previewTemplate(id, body?.layout);
    const res = pdfResponse(buffer, "pratinjau-sertifikat.pdf", "inline");
    res.headers.set("X-Certificate-Design", usedTemplate ? "template" : "default");
    return res;
  } catch (error) {
    return errorResponse(error);
  }
}
