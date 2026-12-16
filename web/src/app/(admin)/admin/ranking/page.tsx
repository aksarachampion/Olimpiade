import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { RankingManager } from "./ranking-manager";

export const metadata: Metadata = { title: "Manajemen Ranking" };

/** UI-ADM-13 — Ranking Management: hitung, pratinjau, publikasi (empat mata) lewat /api/admin/ranking. */
export default async function RankingPage() {
  await requireStaff();
  return <RankingManager />;
}
