import "server-only";
import { z } from "zod";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "@/server/lib/audit";
import { notFound } from "@/server/lib/errors";

/**
 * Ubah nama & asal sekolah yang DITAMPILKAN untuk satu pendaftaran (ranking, leaderboard, hasil peserta, sertifikat).
 * Yang diubah adalah snapshot pendaftaran, bukan profil akun. Sorotan "kamu"/pemenang di sisi peserta
 * memakai userId sehingga tidak hilang walau nama diubah.
 */
export const displayIdentitySchema = z.object({
  fullName: z.string().trim().min(2, "Nama minimal 2 karakter").max(150),
  schoolName: z.string().trim().min(2, "Asal sekolah minimal 2 karakter").max(200),
  reason: z.string().trim().max(500).optional(),
});

export async function updateDisplayIdentity(actor: Actor, registrationId: string, raw: unknown) {
  const input = displayIdentitySchema.parse(raw);
  return db.$transaction(async (tx) => {
    const before = await tx.registration.findUnique({ where: { id: registrationId }, select: { id: true, fullNameSnapshot: true, schoolNameSnapshot: true } });
    if (!before) throw notFound("Pendaftaran");
    const after = await tx.registration.update({
      where: { id: registrationId },
      data: { fullNameSnapshot: input.fullName, schoolNameSnapshot: input.schoolName },
      select: { id: true, fullNameSnapshot: true, schoolNameSnapshot: true },
    });
    await writeAudit(tx, { actor, action: "RANKING.DISPLAY_IDENTITY", entityType: "registrations", entityId: registrationId, before, after, reason: input.reason || "Koreksi nama/sekolah tampilan ranking" });
    return after;
  });
}
