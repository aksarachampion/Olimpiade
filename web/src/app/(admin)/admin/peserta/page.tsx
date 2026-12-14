import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { PesertaClient } from "./peserta-client";

export const metadata: Metadata = { title: "Manajemen Peserta" };

/** UI-ADM-02 — Participant Management (PANITIA, SUPER_ADMIN); API memakai STAFF_ROLES. */
export default async function PesertaPage() {
  await requireStaff();
  return <PesertaClient />;
}
