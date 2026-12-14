import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { SubjectManager } from "./subject-manager";

export const metadata: Metadata = { title: "Mata Pelajaran" };

/** UI-ADM-05 — Subject Management (PANITIA, SUPER_ADMIN); API memakai STAFF_ROLES. */
export default async function Page() {
  await requireStaff();
  return <SubjectManager />;
}
