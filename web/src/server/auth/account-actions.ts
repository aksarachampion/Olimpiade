"use server";

import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { passwordSchema } from "@/lib/registration-validation";
import { hashPassword, verifyPassword } from "./password";
import { destroySession, getCurrentActor, SESSION_COOKIE } from "./session";

/** Kebijakan password (sama dengan pendaftaran akun: minimal 10 karakter). */
// File "use server" hanya boleh mengekspor fungsi async; batas yang sama dipakai form (account-settings.tsx).
const PASSWORD_MIN = 10;
const PASSWORD_MAX = 128;

export type ChangePasswordState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Partial<Record<"current" | "next" | "confirm", string>>;
};

const schema = z
  .object({
    current: z.string().min(1, "Masukkan password lama."),
    // Aturan yang sama dengan pendaftaran (huruf besar, huruf kecil, angka); berlaku juga untuk staf.
    next: passwordSchema
      .min(PASSWORD_MIN, `Password minimal ${PASSWORD_MIN} karakter.`)
      .max(PASSWORD_MAX, `Password maksimal ${PASSWORD_MAX} karakter.`),
    confirm: z.string().min(1, "Ulangi password baru."),
  })
  .superRefine((v, c) => {
    if (v.next !== v.confirm) c.addIssue({ code: "custom", path: ["confirm"], message: "Konfirmasi tidak sama dengan password baru." });
    if (v.current === v.next) c.addIssue({ code: "custom", path: ["next"], message: "Password baru harus berbeda dari password lama." });
  });

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Ganti password: wajib password lama yang benar. Sesi lain (perangkat lain) dicabut,
 * sesi perangkat ini tetap aktif.
 */
export async function changePassword(input: { current: string; next: string; confirm: string }): Promise<ChangePasswordState> {
  const actor = await getCurrentActor();
  if (!actor) return { error: "Sesi berakhir. Silakan masuk lagi." };

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: ChangePasswordState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as "current" | "next" | "confirm";
      fieldErrors[key] ??= issue.message;
    }
    return { fieldErrors };
  }

  const user = await db.user.findUnique({ where: { id: actor.id }, select: { passwordHash: true, email: true, name: true } });
  if (!user) return { error: "Akun tidak ditemukan." };
  if (!(await verifyPassword(parsed.data.current, user.passwordHash))) {
    return { fieldErrors: { current: "Password lama salah." } };
  }
  const lower = parsed.data.next.toLowerCase();
  if (lower === user.email.toLowerCase() || lower === user.email.split("@")[0]?.toLowerCase()) {
    return { fieldErrors: { next: "Password tidak boleh sama dengan email." } };
  }

  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const currentSessionId = token ? hashToken(token) : null;
  const passwordHash = await hashPassword(parsed.data.next);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: actor.id }, data: { passwordHash } });
    await tx.userSession.updateMany({
      where: { userId: actor.id, revokedAt: null, ...(currentSessionId ? { id: { not: currentSessionId } } : {}) },
      data: { revokedAt: new Date() },
    });
    await writeAudit(tx, { actor, action: "USER.PASSWORD_CHANGE", entityType: "user", entityId: actor.id });
  });
  return { ok: true };
}

/** Keluar dari semua perangkat: cabut SEMUA sesi pengguna (termasuk perangkat ini). */
export async function logoutAllDevices() {
  const actor = await getCurrentActor();
  if (actor) {
    await db.userSession.updateMany({
      where: { userId: actor.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  await destroySession();
  redirect("/login");
}
