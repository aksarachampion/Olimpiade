import type { MedalCategory } from "@/lib/medal";

/** Warna lencana predikat (terang & gelap). Dipakai leaderboard dan halaman hasil. */
export const MEDAL_TONE: Record<MedalCategory, string> = {
  GOLD: "bg-[#FFF4C2] text-[#7A5A00] dark:bg-[#3a2f0a] dark:text-[#FFE08A]",
  SILVER: "bg-[#ECEFF5] text-[#44506A] dark:bg-[#252b44] dark:text-[#D5DCEE]",
  BRONZE: "bg-[#F7E3D2] text-[#7A3E12] dark:bg-[#3a2315] dark:text-[#F3BE8F]",
  PESERTA_AKTIF: "bg-brand-blue-tint text-brand-blue-deep dark:bg-[#15204d] dark:text-[#9fb6ff]",
};
