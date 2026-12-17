import "server-only";
import { createHash, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db } from "@/server/db";
import { AppError } from "@/server/lib/errors";
import { writeAudit } from "@/server/lib/audit";
import type { MailMessage } from "@/server/lib/mailer";
import { passwordSchema } from "@/lib/registration-validation";
import { getSetting } from "@/server/lib/settings";
import { buildPasswordResetEmail } from "@/lib/password-reset-template";
import { hashPassword } from "./password";

/** Lupa password mandiri: kode 6 digit dikirim ke email akun. */
export const RESET_CODE_TTL_MINUTES = 10;
export const RESET_RESEND_SECONDS = 60;
const MAX_CODES_PER_HOUR = 5;
const DELIVERY_PENDING = -2;
const DELIVERY_FAILED = -1;

export type PasswordResetRequest =
  | { kind: "not_found" }
  | { kind: "rate_limited"; retryAfterSeconds: number }
  | { kind: "created"; tokenId: string; ttlMinutes: number; mail: MailMessage };

const emailSchema = z.string().trim().toLowerCase().email("Format email tidak valid.").max(254);

const resetCodeSchema = z.object({
  email: emailSchema,
  code: z.string().trim().regex(/^\d{6}$/, "Kode terdiri dari 6 angka."),
});

const confirmSchema = resetCodeSchema
  .extend({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Konfirmasi password tidak sama." });

const hashCode = (tokenId: string, code: string) => createHash("sha256").update(`${tokenId}:${code}`).digest("hex");

/**
 * Buat kode reset bila email terdaftar dan aktif. Kode belum dianggap terkirim
 * sampai mailer mengonfirmasi penerimaan dari penyedia email.
 */
export async function requestPasswordReset(raw: unknown): Promise<PasswordResetRequest> {
  const { email } = z.object({ email: emailSchema }).parse(raw);
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, status: true, anonymizedAt: true },
  });
  if (!user || user.status !== "ACTIVE" || user.anonymizedAt) return { kind: "not_found" };

  const now = Date.now();
  const configuredTtl = await getSetting("auth.otp_ttl_minutes");
  const ttlMinutes = Number.isFinite(configuredTtl) && configuredTtl > 0 ? configuredTtl : RESET_CODE_TTL_MINUTES;
  let outcome: PasswordResetRequest = { kind: "not_found" };
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`password-reset:${user.id}`}))`;
    const recent = await tx.authToken.findMany({
      where: {
        userId: user.id,
        type: "PASSWORD_RESET",
        attempts: { gte: 0 },
        createdAt: { gte: new Date(now - 60 * 60 * 1000) },
      },
      select: { createdAt: true },
      orderBy: { createdAt: "desc" },
    });
    if (recent.length >= MAX_CODES_PER_HOUR) {
      const oldest = recent[recent.length - 1];
      outcome = { kind: "rate_limited", retryAfterSeconds: Math.max(1, Math.ceil((oldest.createdAt.getTime() + 60 * 60 * 1000 - now) / 1000)) };
      return;
    }
    if (recent[0] && now - recent[0].createdAt.getTime() < RESET_RESEND_SECONDS * 1000) {
      outcome = { kind: "rate_limited", retryAfterSeconds: Math.max(1, Math.ceil((RESET_RESEND_SECONDS * 1000 - (now - recent[0].createdAt.getTime())) / 1000)) };
      return;
    }

    const tokenId = randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await tx.authToken.updateMany({ where: { userId: user.id, type: "PASSWORD_RESET", usedAt: null }, data: { usedAt: new Date() } });
    await tx.authToken.create({
      data: {
        id: tokenId,
        userId: user.id,
        type: "PASSWORD_RESET",
        attempts: DELIVERY_PENDING,
        tokenHash: hashCode(tokenId, code),
        expiresAt: new Date(now + ttlMinutes * 60 * 1000),
      },
    });

    outcome = { kind: "created", tokenId, ttlMinutes, mail: buildPasswordResetEmail(user.name, user.email, code, ttlMinutes) };
  });
  return outcome;
}

/** Delivery state is stored in attempts so failed requests do not consume cooldown. */
export async function invalidateUndeliveredPasswordReset(tokenId: string) {
  await db.authToken.updateMany({
    where: { id: tokenId, type: "PASSWORD_RESET", usedAt: null, attempts: DELIVERY_PENDING },
    data: { usedAt: new Date(), attempts: DELIVERY_FAILED },
  });
}

/** Only provider-accepted OTPs count toward the resend cooldown and attempt limit. */
export async function markPasswordResetDelivered(tokenId: string) {
  const updated = await db.authToken.updateMany({
    where: { id: tokenId, type: "PASSWORD_RESET", usedAt: null, attempts: DELIVERY_PENDING },
    data: { attempts: 0 },
  });
  if (updated.count !== 1) {
    throw new AppError("CONFLICT", "Kode pemulihan tidak lagi aktif. Minta kode baru.");
  }
}

async function findValidPasswordResetCode(input: z.infer<typeof resetCodeSchema>) {
  const maxAttempts = await getSetting("auth.otp_max_attempts");
  const invalid = new AppError("VALIDATION", "Kode salah atau sudah kedaluwarsa. Minta kode baru bila perlu.", { code: "Kode salah atau sudah kedaluwarsa." });

  const user = await db.user.findUnique({ where: { email: input.email }, select: { id: true, status: true, anonymizedAt: true } });
  if (!user || user.status !== "ACTIVE" || user.anonymizedAt) throw invalid;

  const token = await db.authToken.findFirst({
    where: { userId: user.id, type: "PASSWORD_RESET", attempts: { gte: 0 }, usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!token) throw invalid;
  if (token.attempts >= maxAttempts) {
    throw new AppError("VALIDATION", "Terlalu banyak percobaan. Minta kode baru.", { code: "Terlalu banyak percobaan. Minta kode baru." });
  }

  const expected = Buffer.from(token.tokenHash, "hex");
  const actual = Buffer.from(hashCode(token.id, input.code), "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    await db.authToken.update({ where: { id: token.id }, data: { attempts: { increment: 1 } } });
    throw invalid;
  }

  return { user, token };
}

/** Verifikasi OTP untuk tahap UI pertama tanpa mengonsumsi kode. */
export async function verifyPasswordResetCode(raw: unknown) {
  const input = resetCodeSchema.parse(raw);
  await findValidPasswordResetCode(input);
  return { email: input.email };
}

/** Cocokkan kode lalu ganti password; semua sesi lama diputus. */
export async function confirmPasswordReset(raw: unknown) {
  const input = confirmSchema.parse(raw);
  const { user, token } = await findValidPasswordResetCode(input);
  const passwordHash = await hashPassword(input.password);
  await db.$transaction(async (tx) => {
    // Tandai terpakai secara atomik: cegah kode yang sama dipakai dua kali bersamaan.
    const claimed = await tx.authToken.updateMany({ where: { id: token.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) {
      throw new AppError("VALIDATION", "Kode salah atau sudah kedaluwarsa. Minta kode baru bila perlu.", { code: "Kode salah atau sudah kedaluwarsa." });
    }
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, failedLoginCount: 0, lockedUntil: null } });
    const revokedSessions = (await tx.userSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } })).count;
    await writeAudit(tx, {
      actor: null,
      action: "USER.PASSWORD_RESET",
      entityType: "users",
      entityId: user.id,
      after: { revokedSessions, method: "EMAIL_CODE" },
    });
  });
  return { email: input.email };
}
