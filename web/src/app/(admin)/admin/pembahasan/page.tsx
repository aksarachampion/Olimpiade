import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { PembahasanManager } from "./pembahasan-manager";

export const metadata: Metadata = { title: "Pembahasan Soal" };

/** Kunci pembahasan untuk peserta Gratis + status pembahasan per mapel. */
export default async function PembahasanAdminPage() {
  await requireStaff();
  return <PembahasanManager />;
}
