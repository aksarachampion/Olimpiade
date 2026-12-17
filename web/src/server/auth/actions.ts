"use server";

import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/server/db";
import { registerSchema, registrationFailure } from "@/lib/registration-validation";
import { DUMMY_HASH, hashPassword, verifyPassword } from "./password";
import { createSession, destroySession, homeFor } from "./session";
import { getRegistrationLevelOption, getRegistrationLevelUpsertData } from "@/lib/registration-levels";

export type LoginState = {
  error?: string;
  fieldErrors?: { email?: string; password?: string };
  email?: string;
};

export type RegisterState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  success?: string;
};

export async function register(_prev: RegisterState, formData: FormData): Promise<RegisterState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) {
    return {
      fieldErrors: Object.fromEntries(
        Object.entries(parsed.error.flatten().fieldErrors).flatMap(([key, errors]) => errors?.length ? [[key, errors[0]]] : []),
      ),
    };
  }
  const data = parsed.data;
  const levelChoice = getRegistrationLevelOption(data.educationLevelCode);
  if (!levelChoice) return { fieldErrors: { educationLevelCode: "Pilih jenjang pendidikan yang tersedia." } };

  try {
    const passwordHash = await hashPassword(data.password);
    await db.$transaction(async (tx) => {
      const level = await tx.educationLevel.upsert({ ...getRegistrationLevelUpsertData(data.educationLevelCode), select: { id: true } });
      await tx.user.create({
        data: {
          email: data.email,
          name: data.name,
          passwordHash,
          role: "PARTICIPANT",
          profile: {
            create: {
              fullName: data.name,
              gender: data.gender,
              address: data.address,
              whatsappNumber: data.whatsappNumber,
              schoolName: data.schoolName,
              birthDate: new Date(`${data.birthDate}T00:00:00.000Z`),
              educationLevelId: level.id,
            },
          },
        },
      });
    });
    return { success: "Akun berhasil dibuat. Silakan masuk menggunakan email dan password." };
  } catch (error) {
    const referenceId = randomUUID();
    const failure = registrationFailure(error, referenceId);
    if (failure.category !== "duplicate_email") {
      console.error("[register] account creation failed", {
        referenceId,
        category: failure.category,
        errorName: failure.name,
        prismaCode: failure.code,
        target: failure.target,
        constraint: failure.constraint,
      });
    }
    return { error: failure.message };
  }
}

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Email wajib diisi.")
    .email("Format email tidak valid."),
  password: z.string().min(1, "Password wajib diisi."),
});

export async function login(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const email = String(formData.get("email") ?? "");

  if (!parsed.success) {
    const f = parsed.error.flatten().fieldErrors;
    return {
      email,
      fieldErrors: { email: f.email?.[0], password: f.password?.[0] },
    };
  }

  let user;
  try {
    user = await db.user.findUnique({ where: { email: parsed.data.email } });
  } catch (err) {
    console.error("[login] database tidak dapat dihubungi", err);
    return {
      email,
      error: "Server sedang tidak dapat dihubungi. Coba lagi beberapa saat lagi.",
    };
  }

  // Tetap jalankan verifikasi walau email tidak ada, agar waktu respons sama.
  const valid = await verifyPassword(
    parsed.data.password,
    user?.passwordHash ?? DUMMY_HASH,
  );

  // Pesan sengaja umum: tidak membocorkan apakah email terdaftar.
  if (!user || !valid) {
    return { email, error: "Email atau password salah." };
  }
  if (user.status !== "ACTIVE") {
    return { email, error: "Akun ini dinonaktifkan. Hubungi panitia." };
  }

  await db.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });
  await createSession(user.id, formData.get("remember") === "on");
  // Admin dan peserta punya area terpisah.
  redirect(homeFor(user.role));
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
