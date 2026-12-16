import { z } from "zod";
import { getCurrentActor } from "@/server/auth/session";
import { getSetting, setSetting, SETTING_DEFAULTS, type SettingKey } from "@/server/lib/settings";

/** Pengaturan sistem yang benar-benar dipakai backend (twibbon punya route sendiri). */
const EDITABLE = (Object.keys(SETTING_DEFAULTS) as SettingKey[]).filter((key) => key !== "registration.twibbon_url" && key !== "payment.static_qris_file_key" && key !== "vip.initial_loyalty_points");

const MIN_ONE = new Set<SettingKey>(["exam.heartbeat_seconds", "exam.max_events_per_batch", "exam.violation_review_threshold", "auth.otp_ttl_minutes", "auth.otp_max_attempts", "auth.max_failed_logins", "auth.lock_minutes", "ranking.winner_count", "vip.max_subjects"]);

const putSchema = z.object({
  key: z.enum(EDITABLE as [SettingKey, ...SettingKey[]]),
  value: z.union([z.number().int().min(0).max(100000), z.boolean(), z.string().trim().max(200)]),
  reason: z.string().trim().min(3, "Alasan perubahan minimal 3 karakter").max(500),
});

async function superAdmin() {
  const actor = await getCurrentActor();
  if (!actor) return { error: Response.json({ error: "Silakan masuk." }, { status: 401 }) };
  if (actor.role !== "SUPER_ADMIN") return { error: Response.json({ error: "Akses khusus Super Admin." }, { status: 403 }) };
  return { actor };
}

export async function GET() {
  const auth = await superAdmin();
  if (auth.error) return auth.error;
  const values = await Promise.all(EDITABLE.map(async (key) => [key, await getSetting(key)] as const));
  return Response.json({ settings: values.map(([key, value]) => ({ key, value, default: SETTING_DEFAULTS[key] })) });
}

export async function PUT(request: Request) {
  const auth = await superAdmin();
  if (auth.error) return auth.error;
  const parsed = putSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Data tidak valid." }, { status: 422 });
  const { key, value, reason } = parsed.data;
  // Tipe nilai harus sama dengan nilai bawaannya (angka/boolean/teks).
  if (typeof value !== typeof SETTING_DEFAULTS[key]) {
    return Response.json({ error: "Tipe nilai tidak sesuai pengaturan." }, { status: 422 });
  }
  if (key === "vip.early_benefit_limit" && (typeof value !== "number" || value < 1 || value > 300)) {
    return Response.json({ error: "Batas benefit VIP harus 1–300." }, { status: 422 });
  }
  if (key === "exam.violation_review_threshold" && (typeof value !== "number" || value < 1 || value > 100)) {
    return Response.json({ error: "Ambang pemeriksaan pelanggaran harus 1–100." }, { status: 422 });
  }
  // Nilai 0 pada pengaturan ini mematikan fitur (mis. heartbeat 0 detik, OTP 0 percobaan).
  if (MIN_ONE.has(key) && typeof value === "number" && value < 1) {
    return Response.json({ error: "Nilai pengaturan ini minimal 1." }, { status: 422 });
  }
  if (key === "privacy.policy_version" && typeof value === "string" && !value.trim()) {
    return Response.json({ error: "Versi kebijakan tidak boleh kosong." }, { status: 422 });
  }
  await setSetting(auth.actor, key, value, reason);
  return Response.json({ key, value });
}
