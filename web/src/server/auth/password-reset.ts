import "server-only";
import { createHash, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db } from "@/server/db";
import { AppError } from "@/server/lib/errors";
import { writeAudit } from "@/server/lib/audit";
import type { MailMessage } from "@/server/lib/mailer";
import { passwordSchema } from "@/lib/registration-validation";
import { hashPassword } from "./password";

/** Lupa password mandiri: kode 6 digit dikirim ke email akun. */
export const RESET_CODE_TTL_MINUTES = 15;
export const RESET_RESEND_SECONDS = 60;
const MAX_CODES_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;

const emailSchema = z.string().trim().toLowerCase().email("Format email tidak valid.").max(254);

const confirmSchema = z
  .object({
    email: emailSchema,
    code: z.string().trim().regex(/^\d{6}$/, "Kode terdiri dari 6 angka."),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Konfirmasi password tidak sama." });

const hashCode = (tokenId: string, code: string) => createHash("sha256").update(`${tokenId}:${code}`).digest("hex");

/**
 * Buat kode reset bila email terdaftar dan aktif. Selalu "berhasil" bagi
 * pemanggil (tidak membocorkan apakah email terdaftar); mengembalikan email
 * yang harus dikirim, atau null bila tidak ada yang perlu dikirim.
 */
export async function requestPasswordReset(raw: unknown): Promise<MailMessage | null> {
  const { email } = z.object({ email: emailSchema }).parse(raw);
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, status: true, anonymizedAt: true },
  });
  if (!user || user.status !== "ACTIVE" || user.anonymizedAt) return null;

  const now = Date.now();
  const recent = await db.authToken.findMany({
    where: { userId: user.id, type: "PASSWORD_RESET", createdAt: { gte: new Date(now - 60 * 60 * 1000) } },
    select: { createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  if (recent.length >= MAX_CODES_PER_HOUR) return null;
  if (recent[0] && now - recent[0].createdAt.getTime() < RESET_RESEND_SECONDS * 1000) return null;

  const tokenId = randomUUID();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.$transaction([
    // Hanya kode terbaru yang berlaku.
    db.authToken.updateMany({ where: { userId: user.id, type: "PASSWORD_RESET", usedAt: null }, data: { usedAt: new Date() } }),
    db.authToken.create({
      data: {
        id: tokenId,
        userId: user.id,
        type: "PASSWORD_RESET",
        tokenHash: hashCode(tokenId, code),
        expiresAt: new Date(now + RESET_CODE_TTL_MINUTES * 60 * 1000),
      },
    }),
  ]);

  const greeting = `Halo ${user.name},`;
  const text = [
    greeting,
    "",
    "Kami menerima permintaan untuk mengatur ulang password akun Aksara Champion Anda.",
    `Kode verifikasi Anda: ${code}`,
    "",
    `Kode berlaku ${RESET_CODE_TTL_MINUTES} menit dan hanya bisa dipakai sekali. Jangan berikan kode ini kepada siapa pun, termasuk panitia.`,
    "Jika Anda tidak meminta reset password, abaikan email ini; password Anda tidak berubah.",
    "",
    "Salam,",
    "Panitia Aksara Champion",
  ].join("\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;color:#14183a">
  <h2 style="color:#2f3fd9;margin:0 0 16px">Aksara Champion</h2>
  <p>${escapeHtml(greeting)}</p>
  <p>Kami menerima permintaan untuk mengatur ulang password akun Aksara Champion Anda. Masukkan kode berikut di halaman login:</p>
  <p style="font-size:32px;font-weight:bold;letter-spacing:8px;background:#eef0ff;border-radius:12px;padding:16px;text-align:center;margin:20px 0">${code}</p>
  <p style="font-size:14px;color:#5b6075">Kode berlaku ${RESET_CODE_TTL_MINUTES} menit dan hanya bisa dipakai sekali. Jangan berikan kode ini kepada siapa pun, termasuk panitia.</p>
  <p style="font-size:14px;color:#5b6075">Jika Anda tidak meminta reset password, abaikan email ini; password Anda tidak berubah.</p>
  <p>Salam,<br>Panitia Aksara Champion</p>
</div>`;
  return { to: user.email, subject: `Kode reset password Aksara Champion: ${code}`, text, html };
}

/** Cocokkan kode lalu ganti password; semua sesi lama diputus. */
export async function confirmPasswordReset(raw: unknown) {
  const input = confirmSchema.parse(raw);
  const invalid = new AppError("VALIDATION", "Kode salah atau sudah kedaluwarsa. Minta kode baru bila perlu.", { code: "Kode salah atau sudah kedaluwarsa." });

  const user = await db.user.findUnique({ where: { email: input.email }, select: { id: true, status: true, anonymizedAt: true } });
  if (!user || user.status !== "ACTIVE" || user.anonymizedAt) throw invalid;

  const token = await db.authToken.findFirst({
    where: { userId: user.id, type: "PASSWORD_RESET", usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!token) throw invalid;
  if (token.attempts >= MAX_ATTEMPTS) {
    throw new AppError("VALIDATION", "Terlalu banyak percobaan. Minta kode baru.", { code: "Terlalu banyak percobaan. Minta kode baru." });
  }

  const expected = Buffer.from(token.tokenHash, "hex");
  const actual = Buffer.from(hashCode(token.id, input.code), "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    await db.authToken.update({ where: { id: token.id }, data: { attempts: { increment: 1 } } });
    throw invalid;
  }

  const passwordHash = await hashPassword(input.password);
  await db.$transaction(async (tx) => {
    // Tandai terpakai secara atomik: cegah kode yang sama dipakai dua kali bersamaan.
    const claimed = await tx.authToken.updateMany({ where: { id: token.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw invalid;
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

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
