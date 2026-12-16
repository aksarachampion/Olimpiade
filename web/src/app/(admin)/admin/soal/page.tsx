import type { Metadata } from "next";
import { listPackages } from "@/server/modules/questions/admin";
import { PackageManager } from "./package-manager";

export const metadata: Metadata = { title: "Kelola Soal" };

/** UI-ADM-10 — Kelola Soal: susun, validasi, dan kunci paket 30 nomor per jadwal mapel. */
export default async function SoalPage() {
  const initialPackages = await listPackages();
  return <PackageManager initialEvents={initialPackages.events} />;
}
