import { z } from "zod";
import { getCurrentActor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { jsonSafe } from "@/server/lib/json-safe";
import { countUnread, listMyNotifications, markAllRead, markRead } from "@/server/modules/notifications/service";

const unauthenticated = () =>
  Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });

/** Notifikasi in-app milik pengguna yang sedang masuk + jumlah belum dibaca. */
export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return unauthenticated();
  try {
    const [rows, unread] = await Promise.all([listMyNotifications(actor.id), countUnread(actor.id)]);
    return Response.json(jsonSafe({
      unread,
      notifications: rows.map((n) => ({
        id: n.id,
        templateCode: n.templateCode,
        title: n.title,
        body: n.body,
        linkUrl: n.linkUrl,
        readAt: n.readAt,
        createdAt: n.createdAt,
      })),
    }));
  } catch (error) {
    return errorResponse(error);
  }
}

const markSchema = z.union([
  z.object({ id: z.string().uuid() }),
  z.object({ all: z.literal(true) }),
]);

/** Tandai satu notifikasi ({ id }) atau semua ({ all: true }) sudah dibaca. */
export async function POST(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return unauthenticated();
  try {
    const body = markSchema.parse(await request.json());
    if ("id" in body) await markRead(actor.id, body.id);
    else await markAllRead(actor.id);
    return Response.json({ unread: await countUnread(actor.id) });
  } catch (error) {
    return errorResponse(error);
  }
}
