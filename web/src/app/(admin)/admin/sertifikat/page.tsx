import type { Metadata } from "next";
import { NotConnected } from "@/components/admin/not-connected";

export const metadata: Metadata = { title: "Manajemen Sertifikat" };

/** UI-ADM-14 — Certificate Management. Tampilan lama (sertifikat-client.tsx, data contoh) belum disambungkan ke modul certificates. */
export default function SertifikatPage() {
  return <NotConnected title="Manajemen Sertifikat" what="Penerbitan dan pencabutan sertifikat belum punya tampilan admin yang membaca data server." />;
}
