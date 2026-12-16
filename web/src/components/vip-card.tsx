"use client";

import HoloCard from "@/components/reactbits/HoloCard";

/** Artwork kartu memakai rute /demo/kartu-vip yang ditutup di production: jangan tampilkan kartu di sana. */
export const VIP_CARD_AVAILABLE = process.env.NODE_ENV !== "production";

/**
 * Kartu VIP holografik (React Bits HoloCard). Miringkan dengan kursor/jari;
 * klik untuk membalik ke sisi belakang.
 */
export function VipCard({ width = 260 }: { width?: number }) {
  return (
    <HoloCard
      image="/demo/kartu-vip?sisi=depan"
      backImage="/demo/kartu-vip?sisi=belakang"
      alt="Kartu VIP Aksara Champion. Klik untuk membalik."
      preset="gold"
      foilColor="#E3FF3B"
      intensity={0.7}
      width={width}
      radius={18}
    />
  );
}
