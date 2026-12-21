import "server-only";
import { db, type Tx } from "@/server/db";

/** Kode 4 jenjang dasar; pesertanya hanya mengikuti mapel jenjangnya sendiri. */
export const BASE_LEVEL_CODES = ["SD", "SMP", "SMA", "UNIVERSITAS"] as const;

/**
 * Jenjang tambahan (kategori terbuka) yang boleh diikuti peserta dengan jenjang profil tertentu.
 * Mis. jenjang "Umum" dengan eligibleLevelCodes ["SMA","UNIVERSITAS"] terbuka untuk siswa SMA & mahasiswa.
 */
export async function openLevelIdsFor(profileLevelId: string, client: Tx | typeof db = db) {
  const profileLevel = await client.educationLevel.findUnique({ where: { id: profileLevelId }, select: { code: true } });
  if (!profileLevel) return [];
  const open = await client.educationLevel.findMany({
    where: { isActive: true, id: { not: profileLevelId }, eligibleLevelCodes: { has: profileLevel.code } },
    select: { id: true },
  });
  return open.map((l) => l.id);
}
