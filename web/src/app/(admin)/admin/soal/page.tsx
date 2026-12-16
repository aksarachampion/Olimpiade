import type { Metadata } from "next";
import { PackageManager } from "./package-manager";

export const metadata: Metadata = { title: "Kelola Soal" };

/** UI-ADM-10 — Kelola Soal: susun, validasi, dan kunci paket 30 nomor per jadwal mapel. */
export default function SoalPage() {
  return <PackageManager />;
}
