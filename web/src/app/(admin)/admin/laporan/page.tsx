import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { LaporanClient } from "./laporan-client";

export const metadata: Metadata = { title: "Laporan & Ekspor" };

/** UI-ADM-19 — Laporan & Ekspor dari data server. API memakai STAFF_ROLES (SUPER_ADMIN, ADMIN). */
export default async function LaporanPage() {
  await requireStaff();
  return <LaporanClient />;
}
