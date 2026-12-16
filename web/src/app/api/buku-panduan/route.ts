import { serveGuidebook } from "@/server/modules/competitions/guidebook";

export const runtime = "nodejs";

/**
 * GET /api/buku-panduan?eventId=<uuid>[&download=1]
 * PDF buku panduan event (inline). Akun yang login boleh membaca event yang sudah terbit;
 * 404 GUIDEBOOK_MISSING bila panitia belum mengunggah (production).
 */
export function GET(request: Request) {
  return serveGuidebook(request);
}
