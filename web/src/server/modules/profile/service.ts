import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { AppError } from "@/server/lib/errors";
import { getSetting } from "@/server/lib/settings";
import { normalizeWhatsapp } from "@/lib/phone";
import { ADDRESS_MAX, ADDRESS_MIN, SCHOOL_MAX, SCHOOL_MIN, personNameSchema } from "@/lib/registration-validation";

/** FC-02 Lengkapi profil peserta. */

/** Jenjang dan kelas hanya boleh diubah sekali dalam periode ini. */
export const EDUCATION_CHANGE_COOLDOWN_MONTHS = 3;

export const profileSchema = z.object({
  fullName: personNameSchema,
  gender: z.enum(["MALE", "FEMALE"]).optional(),
  address: z.string().trim().min(ADDRESS_MIN, "Alamat terlalu pendek").max(ADDRESS_MAX),
  whatsappNumber: z
    .string()
    .trim()
    .transform(normalizeWhatsapp)
    .refine((v) => /^\+62\d{8,13}$/.test(v), "Nomor WhatsApp tidak valid"),
  schoolName: z.string().trim().min(SCHOOL_MIN, "Nama sekolah wajib diisi").max(SCHOOL_MAX),
  educationLevelId: z.string().uuid("Pilih jenjang"),
  grade: z.string().trim().max(20).optional(),
  birthDate: z.coerce.date().optional(),
  guardianName: z.string().trim().max(150).optional(),
  guardianConsent: z.boolean().optional(),
  /** Wajib saat profil pertama kali dibuat; pada pembaruan berikutnya persetujuan sudah tersimpan. */
  privacyConsent: z.literal(true, { error: "Persetujuan kebijakan privasi wajib dicentang" }).optional(),
});

export function getProfile(userId: string) {
  return db.participantProfile.findUnique({ where: { userId }, include: { educationLevel: true } });
}

/** Tanggal paling cepat peserta boleh mengubah jenjang/kelas lagi (null = boleh sekarang). */
export function educationChangeAvailableAt(changedAt: Date | null, now = new Date()) {
  if (!changedAt) return null;
  const next = new Date(changedAt);
  next.setMonth(next.getMonth() + EDUCATION_CHANGE_COOLDOWN_MONTHS);
  return next.getTime() > now.getTime() ? next : null;
}

/** Profil untuk peserta, dengan informasi kapan jenjang/kelas boleh diubah lagi. */
export async function getParticipantProfile(userId: string) {
  const profile = await getProfile(userId);
  if (!profile) return null;
  const availableAt = educationChangeAvailableAt(profile.educationChangedAt);
  return { ...profile, educationChangeAvailableAt: availableAt?.toISOString() ?? null };
}

const dateLabel = (value: Date) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }).format(value);

/**
 * Simpan profil. Perubahan jenjang atau kelas oleh peserta yang sudah pernah mengisi jenjang
 * hanya diizinkan sekali per 3 bulan; validasinya di sini (server), bukan di form.
 */
export async function saveProfile(userId: string, raw: unknown) {
  const { privacyConsent, guardianConsent, ...data } = profileSchema.parse(raw);
  const policyVersion = await getSetting("privacy.policy_version");
  const now = new Date();
  return db.$transaction(async (tx) => {
    const existing = await tx.participantProfile.findUnique({ where: { userId } });
    if (!existing && privacyConsent !== true) {
      throw new AppError("VALIDATION", "Persetujuan kebijakan privasi wajib dicentang");
    }
    const levelChanged = Boolean(existing?.educationLevelId) && existing!.educationLevelId !== data.educationLevelId;
    const gradeChanged = Boolean(existing?.grade) && existing!.grade !== (data.grade ?? "");
    const educationChanged = levelChanged || gradeChanged;
    if (educationChanged && existing?.educationChangedAt) {
      const availableAt = educationChangeAvailableAt(existing.educationChangedAt, now);
      if (availableAt) {
        throw new AppError(
          "VALIDATION",
          `Jenjang dan kelas hanya dapat diubah sekali dalam ${EDUCATION_CHANGE_COOLDOWN_MONTHS} bulan. Perubahan berikutnya dapat dilakukan mulai ${dateLabel(availableAt)}.`,
        );
      }
    }
    return tx.participantProfile.upsert({
      where: { userId },
      create: {
        ...data,
        userId,
        guardianConsentAt: guardianConsent ? now : null,
        privacyConsentAt: now,
        privacyPolicyVersion: policyVersion,
      },
      update: {
        ...data,
        ...(guardianConsent ? { guardianConsentAt: now } : {}),
        ...(educationChanged ? { educationChangedAt: now } : {}),
      },
    });
  });
}

/** Profil dianggap lengkap bila semua field wajib FC-02 terisi. */
export function isProfileComplete(p: Awaited<ReturnType<typeof getProfile>>) {
  return !!p && !!p.fullName && !!p.address && !!p.whatsappNumber && !!p.schoolName && !!p.educationLevelId;
}
