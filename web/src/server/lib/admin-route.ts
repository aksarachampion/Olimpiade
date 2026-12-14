import "server-only";
import { getCurrentActor, type Actor } from "@/server/auth/session";
import { errorResponse } from "@/server/lib/errors";
import { jsonSafe } from "@/server/lib/json-safe";

type Role = Actor["role"];

/**
 * Pembungkus route handler admin: cek sesi + peran, jalankan `fn`,
 * ubah hasil ke JSON (BigInt aman) dan error ke format standar.
 */
export async function adminRoute(roles: Role[], fn: (actor: Actor) => Promise<unknown>, status = 200) {
  const actor = await getCurrentActor();
  if (!actor) return Response.json({ error: { code: "UNAUTHENTICATED", message: "Silakan masuk terlebih dahulu." } }, { status: 401 });
  if (!roles.includes(actor.role)) return Response.json({ error: { code: "FORBIDDEN", message: "Anda tidak memiliki akses untuk tindakan ini." } }, { status: 403 });
  try {
    return Response.json(jsonSafe(await fn(actor)), { status });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Ambil query string sebagai objek polos (nilai kosong dibuang) untuk divalidasi zod. */
export function searchParamsObject(request: Request) {
  const out: Record<string, string> = {};
  new URL(request.url).searchParams.forEach((value, key) => {
    if (value !== "") out[key] = value;
  });
  return out;
}
