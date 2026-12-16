import { after } from "next/server";
import { errorResponse } from "@/server/lib/errors";
import { sendMail } from "@/server/lib/mailer";
import { RESET_CODE_TTL_MINUTES, RESET_RESEND_SECONDS, requestPasswordReset } from "@/server/auth/password-reset";

/**
 * Minta kode reset password (`{ email }`). Jawaban selalu sama, terdaftar atau
 * tidak, agar tidak bisa dipakai menebak email. Email dikirim setelah respons.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  try {
    const mail = await requestPasswordReset(await request.json().catch(() => ({})));
    if (mail) after(() => sendMail(mail).then(() => undefined));
    return Response.json(
      { ok: true, ttlMinutes: RESET_CODE_TTL_MINUTES, resendSeconds: RESET_RESEND_SECONDS },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
