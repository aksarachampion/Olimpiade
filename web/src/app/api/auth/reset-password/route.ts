import { errorResponse } from "@/server/lib/errors";
import { confirmPasswordReset, verifyPasswordResetCode } from "@/server/auth/password-reset";

/** Verifikasi OTP atau ganti password dengan kode dari email. */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  try {
    const body: unknown = await request.json().catch(() => ({}));
    if (typeof body === "object" && body !== null && "action" in body && body.action === "verify") {
      await verifyPasswordResetCode(body);
      return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    }
    const result = await confirmPasswordReset(body);
    return Response.json({ ok: true, email: result.email }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
