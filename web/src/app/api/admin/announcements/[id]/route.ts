import { z } from "zod";
import { STAFF_ROLES } from "@/server/auth/session";
import { adminRoute } from "@/server/lib/admin-route";
import { archiveAnnouncement, publishAnnouncement, saveAnnouncement } from "@/server/modules/announcements/service";

type Ctx = { params: Promise<{ id: string }> };

/** Simpan perubahan isi. Body `{ ..., publish: true }` sekaligus menerbitkan (bila belum terbit). */
export async function PATCH(request: Request, context: Ctx) {
  return adminRoute(STAFF_ROLES, async (actor) => {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const row = await saveAnnouncement(actor, body, id);
    return { announcement: body?.publish === true && row.status !== "PUBLISHED" ? await publishAnnouncement(actor, id) : row };
  });
}

const actionSchema = z.object({ action: z.enum(["publish", "archive"]) });

/** Aksi status: `{ action: "publish" }` atau `{ action: "archive" }` (tarik dari tayangan). */
export async function POST(request: Request, context: Ctx) {
  return adminRoute(STAFF_ROLES, async (actor) => {
    const { id } = await context.params;
    const { action } = actionSchema.parse(await request.json().catch(() => ({})));
    return { announcement: action === "publish" ? await publishAnnouncement(actor, id) : await archiveAnnouncement(actor, id) };
  });
}

/** Hapus (soft delete). */
export async function DELETE(request: Request, context: Ctx) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  return adminRoute(STAFF_ROLES, async (actor) => ({ announcement: await archiveAnnouncement(actor, (await context.params).id, true) }));
}
