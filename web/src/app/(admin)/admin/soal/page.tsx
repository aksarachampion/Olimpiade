import type { Metadata } from "next";
import { NotConnected } from "@/components/admin/not-connected";

export const metadata: Metadata = { title: "Kelola Soal" };

/** UI-ADM-10 — Question Management. Tampilan lama (soal-client.tsx, data contoh) belum disambungkan ke modul questions. */
export default function SoalPage() {
  return <NotConnected title="Kelola Soal" what="Editor soal dan penyusun paket belum disambungkan ke data soal di server." />;
}
