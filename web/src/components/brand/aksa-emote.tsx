import { cx } from "@/components/ui/primitives";
import { Mascot, type MascotPose } from "./mascot";

/** Emote Aksa: satu pose ditambah tanda beranimasi di sekelilingnya. */
const EMOTES: Record<"bingung" | "tanya" | "ngantuk", { pose: MascotPose; motion: string; mark: string; marks: number[][] }> = {
  // [kiri %, atas %, ukuran px, miring deg]
  bingung: { pose: "bingung", motion: "aksa-puzzled", mark: "?", marks: [] },
  tanya: { pose: "tanya", motion: "aksa-float", mark: "?", marks: [[2, 2, 40, -20], [24, -9, 26, 10], [56, -8, 46, 14], [98, 44, 30, 24], [-7, 30, 28, -26], [94, 66, 22, -10], [-2, 55, 36, 16]] },
  ngantuk: { pose: "santai", motion: "aksa-float", mark: "z", marks: [[66, 4, 18, -10], [77, -6, 24, 8], [86, -18, 30, -6]] },
};

export function AksaEmote({ mood, sizes, className }: { mood: keyof typeof EMOTES; sizes: string; className?: string }) {
  const { pose, motion, mark, marks } = EMOTES[mood];
  return (
    <div className={cx("relative", className)}>
      <div className={motion}>
        <Mascot pose={pose} sizes={sizes} className="w-full" />
      </div>
      {marks.map(([left, top, size, tilt], index) => (
        <span
          key={index}
          aria-hidden="true"
          className={cx("aksa-mark pointer-events-none absolute font-extrabold leading-none", index % 2 ? "text-[#3a4efb] dark:text-[#62e4d4]" : "text-[#f5b42a]")}
          style={{ left: `${left}%`, top: `${top}%`, fontSize: size, animationDelay: `${-index * 0.45}s`, "--tilt": `${tilt}deg` } as React.CSSProperties}
        >
          {mark}
        </span>
      ))}
    </div>
  );
}
