import { adminRoute } from "@/server/lib/admin-route";
import { createStaff, listStaff } from "@/server/modules/staff/service";

/** UI-ADM-03 — daftar akun staf (khusus SUPER_ADMIN). */
export async function GET() {
  return adminRoute(["SUPER_ADMIN"], async (actor) => ({
    staff: (await listStaff()).map(({ id, ...u }) => ({ id, ...u, isSelf: id === actor.id })),
  }));
}

/**
 * Tambah akun staf `{ name, email, role: "ADMIN" | "EXAMINER" }` (khusus SUPER_ADMIN).
 * Membalas `{ user, temporaryPassword }` dengan status 201; password sementara hanya dikirim
 * SEKALI ini. Email yang sudah dipakai → 409.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  const response = await adminRoute(
    ["SUPER_ADMIN"],
    async (actor) => createStaff(actor, await request.json().catch(() => ({}))),
    201,
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}
