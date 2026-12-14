import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { LoyaltyManager } from "./loyalty-manager";

export const metadata: Metadata = { title: "Poin Loyalti" };

/** UI-ADM-18 — API memakai STAFF_ROLES (SUPER_ADMIN, ADMIN). */
export default async function AdminLoyaltyPage() {
  await requireStaff();
  return <LoyaltyManager />;
}
