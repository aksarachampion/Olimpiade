import { errorResponse } from "@/server/lib/errors";
import { confirmPasswordReset } from "@/server/auth/password-reset";

/** Ganti password dengan kode dari email (`{ email, code, password, confirmPassword }`). */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  try {
    const result = await confirmPasswordReset(await request.json().catch(() => ({})));
    return Response.json({ ok: true, email: result.email }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
