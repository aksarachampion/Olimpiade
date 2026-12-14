import type { Metadata } from "next";
import { NotConnected } from "@/components/admin/not-connected";

export const metadata: Metadata = { title: "Manajemen Penilaian" };

/** UI-ADM-12 — Scoring Management. Tampilan lama (penilaian-client.tsx, data contoh) belum disambungkan ke modul scoring. */
export default function PenilaianPage() {
  return (
    <NotConnected
      title="Manajemen Penilaian"
      what="Hasil penilaian, anulir soal, dan rescore belum punya tampilan admin yang membaca data server."
      related={[{ href: "/admin/ujian", label: "Monitoring ujian" }]}
    />
  );
}
