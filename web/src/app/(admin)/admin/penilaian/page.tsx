import type { Metadata } from "next";
import { requireAdmin } from "@/server/auth/session";
import { ScoringManager } from "./scoring-manager";

export const metadata: Metadata = { title: "Manajemen Penilaian" };

/** UI-ADM-12 — Scoring Management. Examiner boleh melihat; aksi penilaian hanya staf (dicek di API). */
export default async function PenilaianPage() {
  await requireAdmin();
  return <ScoringManager />;
}
