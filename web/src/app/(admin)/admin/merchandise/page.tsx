import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { MerchandiseManager } from "./merchandise-manager";

export const metadata: Metadata = { title: "Merchandise" };

/** UI-ADM-19 — API memakai STAFF_ROLES (SUPER_ADMIN, ADMIN). */
export default async function AdminMerchandisePage() {
  await requireStaff();
  return <MerchandiseManager />;
}
