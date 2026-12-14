import type { Metadata } from "next";
import { NotConnected } from "@/components/admin/not-connected";

export const metadata: Metadata = { title: "Bank Soal" };

/** UI-ADM-09 — Question Bank. Tampilan lama (bank-soal-client.tsx, data contoh) belum disambungkan ke modul questions. */
export default function BankSoalPage() {
  return <NotConnected title="Bank Soal" what="Bank soal untuk penyusun belum disambungkan ke data soal di server." />;
}
