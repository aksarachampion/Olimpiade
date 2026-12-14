/** Waktu server (untuk cek selisih jam perangkat peserta). Tidak butuh login, tanpa cache. */
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ serverNow: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
