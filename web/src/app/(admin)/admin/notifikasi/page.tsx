import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { NotificationManager } from "./notification-manager";

export const metadata: Metadata = { title: "Notifikasi" };

/** Broadcast notifikasi in-app dari admin. API memakai STAFF_ROLES (SUPER_ADMIN, ADMIN). */
export default async function AdminNotificationPage() {
  await requireStaff();
  return <NotificationManager />;
}
