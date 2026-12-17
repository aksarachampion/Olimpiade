import { after } from "next/server";
import { errorResponse } from "@/server/lib/errors";
import { sendMail } from "@/server/lib/mailer";
import { RESET_CODE_TTL_MINUTES, RESET_RESEND_SECONDS, requestPasswordReset } from "@/server/auth/password-reset";
import { getSetting } from "@/server/lib/settings";

const ipWindows = new Map<string, { count: number; resetAt: number }>();
const IP_WINDOW_MS = 10 * 60 * 1000;
const IP_MAX_REQUESTS = 10;

function clientIp(request: Request) {
  return (request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "unknown").slice(0, 100);
}

function ipAllowed(request: Request) {
  const now = Date.now();
  if (ipWindows.size > 1000) {
    for (const [key, window] of ipWindows) {
      if (window.resetAt <= now) ipWindows.delete(key);
    }
  }
  const ip = clientIp(request);
  const current = ipWindows.get(ip);
  if (!current || current.resetAt <= now) {
    ipWindows.set(ip, { count: 1, resetAt: now + IP_WINDOW_MS });
    return true;
  }
  if (current.count >= IP_MAX_REQUESTS) return false;
  current.count += 1;
  return true;
}

/**
 * Minta kode reset password (`{ email }`). Jawaban selalu sama, terdaftar atau
 * tidak, agar tidak bisa dipakai menebak email. Email dikirim setelah respons.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return Response.json({ error: { code: "FORBIDDEN", message: "Origin tidak valid." } }, { status: 403 });
  if (!ipAllowed(request)) {
    return Response.json(
      { error: { code: "RATE_LIMITED", message: "Terlalu banyak permintaan. Coba lagi setelah beberapa menit." } },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const mail = await requestPasswordReset(await request.json().catch(() => ({})));
    if (mail) after(() => sendMail(mail).then(() => undefined));
    const ttlMinutes = await getSetting("auth.otp_ttl_minutes");
    return Response.json(
      { ok: true, ttlMinutes: ttlMinutes || RESET_CODE_TTL_MINUTES, resendSeconds: RESET_RESEND_SECONDS },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
