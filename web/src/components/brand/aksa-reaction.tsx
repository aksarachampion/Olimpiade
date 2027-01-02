import { cx } from "@/components/ui/primitives";
import { Mascot, type MascotPose } from "./mascot";

/** Reaksi Aksa untuk hasil yang bagus. Hanya tampilan; dasarnya medali atau posisi yang sudah dihitung server. */
const REACTIONS = {
  // Nilai huruf pada stiker sama dengan MEDAL_INFO (Gold A+, Silver A, Bronze B+).
  nilaiAplus: { pose: "nilaiAplus", line: "Luar biasa! Kamu juaranya!" },
  nilaiA: { pose: "nilaiA", line: "Hebat! Puncaknya sudah dekat." },
  nilaiBplus: { pose: "nilaiBplus", line: "Keren! Kamu dapat medali." },
  juara: { pose: "juara", line: "Luar biasa! Kamu juaranya!" },
  hebat: { pose: "sorak", line: "Hebat! Puncaknya sudah dekat." },
} satisfies Record<string, { pose: MascotPose; line: string }>;

export type Reaction = keyof typeof REACTIONS;

/** `row` = gambar di samping kalimat (untuk di bawah kartu angka); tanpa itu kalimat di atas gambar. */
export function AksaReaction({ mood, row = false, className }: { mood: Reaction; row?: boolean; className?: string }) {
  const { pose, line } = REACTIONS[mood];
  return (
    <div className={cx("pointer-events-none flex items-center", row ? "gap-3 rounded-3xl bg-brand-blue-soft p-3 sm:gap-5 sm:p-4" : "flex-col gap-1", className)}>
      <p className={row ? "order-2 min-w-0 text-sm leading-snug font-bold sm:text-base" : "rounded-2xl bg-white px-3 py-1.5 text-center text-xs leading-snug font-bold text-[#0b1240] shadow-lg"}>{line}</p>
      <Mascot pose={pose} sizes="180px" className={cx("aksa-hidup", row ? "w-24 flex-none sm:w-28" : "w-full")} />
    </div>
  );
}
