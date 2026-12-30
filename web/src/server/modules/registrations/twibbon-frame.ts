import "server-only";
import { head } from "@/server/lib/blob";

/** Bingkai twibbon khusus event disimpan di path tetap (ditimpa saat diganti). */
export const twibbonFramePath = (competitionId: string) => `twibbon-frame/${competitionId}.png`;

/** Apakah event punya bingkai twibbon sendiri? (false bila belum diunggah atau penyimpanan tidak bisa dihubungi) */
export async function hasTwibbonFrame(competitionId: string) {
  try {
    await head(twibbonFramePath(competitionId));
    return true;
  } catch {
    return false;
  }
}

/** Versi file untuk cache-busting saat PNG event ditimpa. */
export async function twibbonFrameVersion(competitionId: string) {
  try {
    const blob = await head(twibbonFramePath(competitionId));
    return String(blob.uploadedAt.getTime());
  } catch {
    return null;
  }
}

/** Baca ukuran PNG dari header IHDR; null bila bukan PNG. */
export function pngSize(bytes: Buffer) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || signature.some((value, index) => bytes[index] !== value)) return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}
