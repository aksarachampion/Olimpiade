import { errorResponse } from "@/server/lib/errors";
import { sendPasswordResetMail } from "@/server/lib/mailer";
import {
  invalidateUndeliveredPasswordReset,
  markPasswordResetDelivered,
  requestPasswordReset,
  RESET_CODE_TTL_MINUTES,
  RESET_RESEND_SECONDS,
} from "@/server/auth/password-reset";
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
 * Minta kode reset password (`{ email }`). Untuk akun yang tersedia, respons
 * sukses hanya diberikan setelah penyedia email menerima pesan.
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
    const reset = await requestPasswordReset(await request.json().catch(() => ({})));
    if (reset.kind === "rate_limited") {
      return Response.json(
        { error: { code: "RATE_LIMITED", message: "Terlalu banyak permintaan kode. Coba lagi setelah masa tunggu berakhir." } },
        {
          status: 429,
          headers: { "Cache-Control": "no-store", "Retry-After": String(reset.retryAfterSeconds) },
        },
      );
    }

    if (reset.kind === "created") {
      const delivery = await sendPasswordResetMail(reset.mail);
      if (!delivery.delivered) {
        await invalidateUndeliveredPasswordReset(reset.tokenId);
        return Response.json(
          {
            error: { code: "PROVIDER_ERROR", message: "Email OTP gagal dikirim. Silakan coba lagi." },
            ...(process.env.NODE_ENV !== "production" ? { diagnostic: delivery.diagnostic } : {}),
          },
          { status: 502, headers: { "Cache-Control": "no-store" } },
        );
      }
      await markPasswordResetDelivered(reset.tokenId);
    }

    const ttlMinutes = reset.kind === "created" ? reset.ttlMinutes : await getSetting("auth.otp_ttl_minutes");
    return Response.json(
      { ok: true, ttlMinutes: ttlMinutes || RESET_CODE_TTL_MINUTES, resendSeconds: RESET_RESEND_SECONDS },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
