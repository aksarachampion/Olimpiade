import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { CertificateManager } from "./certificate-manager";

export const metadata: Metadata = { title: "Manajemen Sertifikat" };

/** UI-ADM-14 — Certificate Management: terbitkan dari ranking terbit, cabut, verifikasi. */
export default async function SertifikatPage() {
  await requireStaff();
  return <CertificateManager />;
}
