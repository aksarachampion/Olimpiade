import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { LevelManager } from "./level-manager";

export const metadata: Metadata = { title: "Jenjang Pendidikan" };

/** UI-ADM-04 — Education Level Management (PANITIA, SUPER_ADMIN); API memakai STAFF_ROLES. */
export default async function Page() {
  await requireStaff();
  return <LevelManager />;
}
