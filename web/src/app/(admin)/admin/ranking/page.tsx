import type { Metadata } from "next";
import { NotConnected } from "@/components/admin/not-connected";

export const metadata: Metadata = { title: "Manajemen Ranking" };

/** UI-ADM-13 — Ranking Management. Tampilan lama (ranking-client.tsx, data contoh) belum disambungkan ke /api/admin/ranking. */
export default function RankingPage() {
  return <NotConnected title="Manajemen Ranking" what="Perhitungan dan publikasi ranking belum punya tampilan admin yang membaca data server." />;
}
