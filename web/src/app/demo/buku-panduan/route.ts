import { serveGuidebook } from "@/server/modules/competitions/guidebook";

// DEMO (development saja): selalu menyajikan PDF demo hasil generate. Peserta memakai /api/buku-panduan.
export function GET(request: Request) {
  if (process.env.NODE_ENV === "production") return new Response("Not Found", { status: 404 });
  return serveGuidebook(request, { forceDemo: true });
}
