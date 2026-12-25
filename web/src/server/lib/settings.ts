import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Actor } from "@/server/auth/session";
import { db } from "@/server/db";
import { writeAudit } from "./audit";

/**
 * Nilai bawaan setting. Semua angka PROVISIONAL/TBD di dokumen disimpan sebagai
 * setting (bisa diubah Super Admin), bukan konstanta di kode.
 */
export const SETTING_DEFAULTS = {
  "registration.twibbon_url": "",
  "payment.static_qris_file_key": "",
  "exam.open_before_minutes": 30, // tombol masuk ujian aktif 30 menit sebelum mulai
  "exam.grace_seconds": 30, // DEC-33
  "exam.heartbeat_seconds": 60,
  "exam.single_active_session": true, // DEC-24
  "exam.max_events_per_batch": 50,
  "exam.violation_review_threshold": 3,
  "auth.otp_ttl_minutes": 10,
  "auth.otp_max_attempts": 5,
  "auth.max_failed_logins": 5,
  "auth.lock_minutes": 15,
  "privacy.policy_version": "2026-12",
  "ranking.winner_count": 3, // DEC-12
  "ranking.four_eyes": true, // DEC-39: penghitung ≠ penerbit ranking
  "leaderboard.grand_prize_title": "",
  "leaderboard.grand_prize_target_points": 0,
  // Angka pada catatan di bawah leaderboard mapel; 0 = catatan disembunyikan.
  "leaderboard.note_champion_participants": 0,
  "leaderboard.note_multi_champion_participants": 0,
  "loyalty.points_per_exam": 10, // DEC-15 (contoh, menunggu keputusan)
  "loyalty.points_per_gold_medal": 3,
  "loyalty.points_per_silver_medal": 2,
  "loyalty.points_per_bronze_medal": 1,
  "vip.initial_loyalty_points": 5,
  "vip.early_benefit_limit": 300,
  "vip.max_subjects": 10,
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
type SettingValue<K extends SettingKey> = (typeof SETTING_DEFAULTS)[K] extends number
  ? number
  : (typeof SETTING_DEFAULTS)[K] extends boolean
    ? boolean
    : string;

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const row = await db.setting.findUnique({ where: { key } });
  return (row?.value ?? SETTING_DEFAULTS[key]) as SettingValue<K>;
}

export async function listSettings() {
  const rows = await db.setting.findMany();
  const stored = new Map(rows.map((r) => [r.key, r]));
  return (Object.keys(SETTING_DEFAULTS) as SettingKey[]).map((key) => ({
    key,
    value: stored.get(key)?.value ?? SETTING_DEFAULTS[key],
    isDefault: !stored.has(key),
    updatedAt: stored.get(key)?.updatedAt ?? null,
  }));
}

/** Ubah setting (Super Admin) + audit log. */
export async function setSetting(actor: Actor, key: SettingKey, value: Prisma.InputJsonValue, reason: string) {
  return db.$transaction(async (tx) => {
    const before = await tx.setting.findUnique({ where: { key } });
    const row = await tx.setting.upsert({
      where: { key },
      create: { key, value, updatedById: actor.id },
      update: { value, updatedById: actor.id },
    });
    await writeAudit(tx, {
      actor,
      action: "SETTING.UPDATE",
      entityType: "settings",
      entityId: key,
      before: before?.value,
      after: value,
      reason,
    });
    return row;
  });
}
