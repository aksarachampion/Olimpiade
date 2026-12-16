import "server-only";
import { z } from "zod";
import { isEmailAlreadyRegisteredError, personNameSchema } from "@/lib/registration-validation";
import { generateTempPassword } from "@/lib/temp-password";
import { hashPassword } from "@/server/auth/password";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { AppError, notFound } from "@/server/lib/errors";

/** UI-ADM-03 Manajemen pengguna staf (khusus SUPER_ADMIN). */

const STAFF = ["SUPER_ADMIN", "ADMIN", "EXAMINER"] as const;

export async function listStaff() {
  const users = await db.user.findMany({
    where: { role: { in: [...STAFF] } },
    orderBy: [{ role: "asc" }, { name: "asc" }],
    select: { id: true, name: true, email: true, role: true, status: true, lastLoginAt: true, createdAt: true, emailVerifiedAt: true },
  });
  const now = new Date();
  const sessions = await db.userSession.groupBy({
    by: ["userId"],
    where: { userId: { in: users.map((u) => u.id) }, revokedAt: null, expiresAt: { gt: now } },
    orderBy: { userId: "asc" },
    _count: { _all: true },
  });
  const active = new Map(sessions.map((s) => [s.userId, (s._count as { _all: number })._all]));
  return users.map((u) => ({ ...u, activeSessions: active.get(u.id) ?? 0 }));
}

/**
 * Peran yang boleh dibuat dari panel. SUPER_ADMIN sengaja tidak bisa dibuat langsung:
 * buat sebagai Panitia lalu naikkan perannya (wajib alasan, ber-audit) bila memang perlu.
 */
const CREATABLE = ["ADMIN", "EXAMINER"] as const;

export const staffCreateSchema = z.object({
  name: personNameSchema,
  email: z.string().trim().toLowerCase().email("Format email tidak valid.").max(254),
  role: z.enum(CREATABLE, { message: "Peran harus Panitia atau Examiner." }),
});

/**
 * Buat akun staf baru dengan password sementara buatan server. Password polos hanya
 * dikembalikan sekali ke pemanggil dan tidak masuk audit log. Email ganda → 409.
 */
export async function createStaff(actor: Actor, raw: unknown) {
  const input = staffCreateSchema.parse(raw);
  const duplicate = () => new AppError("CONFLICT", "Email sudah dipakai akun lain.", { email: "Email sudah dipakai akun lain." });
  if (await db.user.findUnique({ where: { email: input.email }, select: { id: true } })) throw duplicate();
  const temporaryPassword = generateTempPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  try {
    const user = await db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { name: input.name, email: input.email, role: input.role, status: "ACTIVE", passwordHash },
        select: { id: true, name: true, email: true, role: true, status: true, createdAt: true },
      });
      await writeAudit(tx, {
        actor,
        action: "USER.CREATE_STAFF",
        entityType: "users",
        entityId: created.id,
        after: { name: created.name, email: created.email, role: created.role, status: created.status },
      });
      return created;
    });
    return { user, temporaryPassword };
  } catch (error) {
    if (isEmailAlreadyRegisteredError(error)) throw duplicate();
    throw error;
  }
}

export const staffUpdateSchema = z
  .object({
    role: z.enum(STAFF).optional(),
    status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
    reason: z.string().trim().min(5, "Alasan minimal 5 karakter").max(500),
  })
  .refine((v) => v.role || v.status, { message: "Tidak ada perubahan", path: ["role"] });

/**
 * Ubah peran atau status akun staf. Tidak boleh mengubah akun sendiri dan
 * tidak boleh menyisakan nol Super Admin aktif. Menangguhkan = cabut semua sesi.
 */
export async function updateStaff(actor: Actor, id: string, raw: unknown) {
  const input = staffUpdateSchema.parse(raw);
  if (id === actor.id) throw new AppError("FORBIDDEN", "Anda tidak dapat mengubah peran atau status akun sendiri.");
  return db.$transaction(async (tx) => {
    const before = await tx.user.findFirst({ where: { id, role: { in: [...STAFF] } }, select: { id: true, role: true, status: true } });
    if (!before) throw notFound("Pengguna staf");
    const role = input.role ?? before.role;
    const status = input.status ?? before.status;
    if (role === before.role && status === before.status) throw new AppError("INVALID_STATE", "Tidak ada perubahan.");
    if (before.role === "SUPER_ADMIN" && before.status === "ACTIVE" && (role !== "SUPER_ADMIN" || status !== "ACTIVE")) {
      const others = await tx.user.count({ where: { role: "SUPER_ADMIN", status: "ACTIVE", id: { not: id } } });
      if (others === 0) throw new AppError("INVALID_STATE", "Minimal harus ada satu Super Admin aktif.");
    }
    const after = await tx.user.update({ where: { id }, data: { role, status }, select: { id: true, role: true, status: true } });
    let revokedSessions = 0;
    if (status !== "ACTIVE") {
      revokedSessions = (await tx.userSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })).count;
    }
    await writeAudit(tx, {
      actor,
      action: role !== before.role ? "USER.ROLE" : "USER.STATUS",
      entityType: "users",
      entityId: id,
      before,
      after: { ...after, revokedSessions },
      reason: input.reason,
    });
    return { ...after, revokedSessions };
  });
}
