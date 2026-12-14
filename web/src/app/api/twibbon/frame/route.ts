import { getCurrentActor } from "@/server/auth/session";
import { get } from "@/server/lib/blob";
import { twibbonFramePath } from "@/server/modules/registrations/twibbon-frame";

/** Bingkai twibbon khusus event (untuk pembuat twibbon & pratinjau admin). 404 = pakai bingkai bawaan. */
export async function GET(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  const eventId = new URL(request.url).searchParams.get("eventId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return Response.json({ error: { code: "VALIDATION", message: "Event tidak valid." } }, { status: 422 });
  try {
    const blob = await get(twibbonFramePath(eventId), { access: "private" });
    if (!blob || blob.statusCode !== 200) return Response.json({ error: { code: "NOT_FOUND", message: "Event ini memakai bingkai bawaan." } }, { status: 404 });
    return new Response(blob.stream, { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return Response.json({ error: { code: "NOT_FOUND", message: "Bingkai tidak tersedia." } }, { status: 404 });
  }
}
