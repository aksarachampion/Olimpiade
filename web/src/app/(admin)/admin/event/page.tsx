import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { LiveEventManager } from "./live-event-manager";

export const metadata: Metadata = { title: "Kelola Event" };

// UI-ADM-06 — Competition Management (PANITIA, SUPER_ADMIN).
export default async function EventPage() {
  const actor = await requireStaff();
  return <LiveEventManager canDelete={actor.role === "SUPER_ADMIN"} />;
}
