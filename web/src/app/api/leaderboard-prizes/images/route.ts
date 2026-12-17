import { getCurrentActor } from "@/server/auth/session";
import { get } from "@/server/lib/blob";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const actor = await getCurrentActor();
  if (!actor || actor.role !== "PARTICIPANT") return Response.json({ error: "FORBIDDEN" }, { status: 403 });
  const key = new URL(request.url).searchParams.get("key") ?? "";
  if (!/^leaderboard-prizes\/[\w.-]+$/.test(key)) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  try {
    const blob = await get(key, { access: "private" });
    if (!blob || blob.statusCode !== 200) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
    return new Response(blob.stream, { headers: { "Content-Type": blob.blob.contentType ?? "application/octet-stream", "Cache-Control": "private, max-age=300" } });
  } catch {
    return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  }
}
