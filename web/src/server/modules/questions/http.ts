import "server-only";
import { adminRoute } from "@/server/lib/admin-route";
import type { Actor } from "@/server/auth/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Route mutasi bank soal/paket: tolak permintaan lintas origin (CSRF), lalu pakai adminRoute. */
export async function mutationRoute(request: Request, roles: Actor["role"][], fn: (actor: Actor) => Promise<unknown>, status = 200) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  }
  return adminRoute(roles, fn, status);
}

export function badId(id: string) {
  return UUID.test(id) ? null : Response.json({ error: { code: "NOT_FOUND", message: "Data tidak ditemukan." } }, { status: 404 });
}

/** Body JSON aman: body rusak → objek kosong (lalu ditolak validasi zod). */
export async function bodyOf(request: Request): Promise<unknown> {
  return request.json().catch(() => ({}));
}
