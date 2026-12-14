import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { AnnouncementManager } from "./announcement-manager";

export const metadata: Metadata = { title: "Pengumuman" };

/** UI-ADM-17 — API memakai STAFF_ROLES (SUPER_ADMIN, ADMIN). */
export default async function AdminAnnouncementPage() {
  await requireStaff();
  return <AnnouncementManager />;
}
