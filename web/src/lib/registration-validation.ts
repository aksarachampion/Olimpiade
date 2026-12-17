import { z } from "zod";
import { normalizeWhatsapp } from "./phone.ts";
import { registrationLevelCodeSchema } from "./registration-levels.ts";

/**
 * Aturan identitas yang SAMA untuk daftar akun dan Profil, supaya data yang lolos saat
 * daftar selalu bisa disimpan lagi di Profil. Nama dicetak di sertifikat, jadi hanya huruf
 * (termasuk huruf beraksen), spasi, petik, titik, koma, dan tanda hubung.
 */
export const PERSON_NAME_MIN = 2;
export const PERSON_NAME_MAX = 100;
export const PERSON_NAME_PATTERN = /^[\p{L}\p{M} '.,\-]+$/u;
export const PERSON_NAME_MESSAGE = "Nama hanya boleh berisi huruf, spasi, petik, titik, koma, atau tanda hubung.";
export const ADDRESS_MIN = 5;
export const ADDRESS_MAX = 500;
export const SCHOOL_MIN = 2;
export const SCHOOL_MAX = 180;

export const personNameSchema = z.string().trim()
  .min(PERSON_NAME_MIN, `Nama minimal ${PERSON_NAME_MIN} karakter.`)
  .max(PERSON_NAME_MAX, `Nama maksimal ${PERSON_NAME_MAX} karakter.`)
  .regex(PERSON_NAME_PATTERN, PERSON_NAME_MESSAGE);

/** Aturan password akun (daftar, reset lewat email). */
export const passwordSchema = z.string().min(10, "Password minimal 10 karakter.").max(128)
  .regex(/[A-Z]/, "Password harus mengandung huruf besar.")
  .regex(/[a-z]/, "Password harus mengandung huruf kecil.")
  .regex(/[0-9]/, "Password harus mengandung angka.");

export const registerSchema = z.object({
  name: personNameSchema,
  email: z.string().trim().toLowerCase().email("Format email tidak valid.").max(254),
  gender: z.enum(["MALE", "FEMALE"], { error: "Pilih jenis kelamin." }),
  password: passwordSchema,
  confirmPassword: z.string(),
  address: z.string().trim().min(ADDRESS_MIN, "Alamat wajib diisi.").max(ADDRESS_MAX),
  whatsappNumber: z.string().trim().max(30)
    .transform(normalizeWhatsapp)
    .refine((value) => /^\+62\d{8,13}$/.test(value), "Nomor HP tidak valid. Gunakan nomor Indonesia, contoh 0812xxxxxxxx."),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal lahir wajib dipilih.")
    .refine((value) => {
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value && date < new Date();
    }, "Tanggal lahir tidak valid."),
  schoolName: z.string().trim().min(SCHOOL_MIN, "Nama institusi wajib diisi.").max(SCHOOL_MAX),
  educationLevelCode: registrationLevelCodeSchema,
}).refine((data) => data.password === data.confirmPassword, {
  path: ["confirmPassword"],
  message: "Konfirmasi password tidak sama.",
});

export function isEmailAlreadyRegisteredError(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error) || error.code !== "P2002") return false;
  const meta = "meta" in error && error.meta && typeof error.meta === "object" ? error.meta : null;
  const target = meta && "target" in meta ? meta.target : undefined;
  if (Array.isArray(target)) return target.some((column) => String(column).toLowerCase().includes("email"));
  if (typeof target === "string") return target.toLowerCase().includes("email");
  return false;
}

function errorRecord(error: unknown): Record<string, unknown> | null {
  return error && typeof error === "object" ? error as Record<string, unknown> : null;
}

/** Only stable error metadata is exposed/logged; never serialize Prisma's full error object. */
export function registrationFailure(error: unknown, referenceId: string) {
  const record = errorRecord(error);
  const code = typeof record?.code === "string" ? record.code : undefined;
  const meta = errorRecord(record?.meta);
  const targetValue = meta?.target;
  const target = Array.isArray(targetValue)
    ? targetValue.filter((item): item is string => typeof item === "string")
    : typeof targetValue === "string" ? [targetValue] : [];
  const constraint = typeof meta?.constraint === "string" ? meta.constraint : undefined;
  const safeColumns = ["privacy_consent_at", "privacy_policy_version", "privacyConsentAt", "privacyPolicyVersion"];
  const errorText = error instanceof Error ? error.message.toLowerCase() : "";
  const inferredColumns = safeColumns.filter((column) => errorText.includes(column.toLowerCase()));
  const safeTarget = [...new Set([...target, ...inferredColumns])];
  const targetText = [...safeTarget, constraint ?? ""].join(" ").toLowerCase();
  const name = error instanceof Error ? error.name : "UnknownError";

  if (isEmailAlreadyRegisteredError(error)) {
    return { message: "Email sudah terdaftar. Silakan masuk atau gunakan email lain.", category: "duplicate_email", code, name, target: safeTarget, constraint };
  }
  if (["P2011", "P2012"].includes(code ?? "") && /privacy_consent_at|privacy_policy_version/.test(targetText)) {
    return { message: "Database registrasi belum tersinkron. Kolom persetujuan privasi masih diwajibkan; hubungi administrator untuk memperbarui migration database.", category: "database_migration_required", code, name, target: safeTarget, constraint };
  }
  if (code === "P2011" || code === "P2012") {
    return { message: `Database menolak kolom profil wajib. Periksa migration/schema; hubungi administrator dengan kode ${referenceId}.`, category: "database_required_field", code, name, target: safeTarget, constraint };
  }
  if (code === "P2022") {
    return { message: `Schema database belum sesuai versi aplikasi. Hubungi administrator dengan kode ${referenceId}.`, category: "database_schema_mismatch", code, name, target: safeTarget, constraint };
  }
  if (code === "P2003") {
    return { message: `Relasi data jenjang belum tersedia di database. Hubungi administrator dengan kode ${referenceId}.`, category: "database_relation_error", code, name, target: safeTarget, constraint };
  }
  if (name === "PrismaClientInitializationError") {
    return { message: `Database tidak dapat dihubungi. Coba lagi nanti atau hubungi administrator dengan kode ${referenceId}.`, category: "database_unavailable", code, name, target: safeTarget, constraint };
  }
  return { message: `Registrasi gagal karena kesalahan server. Hubungi administrator dengan kode ${referenceId}.`, category: "internal_error", code, name, target: safeTarget, constraint };
}
