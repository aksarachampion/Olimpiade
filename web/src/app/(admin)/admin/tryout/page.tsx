import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { TryoutManager } from "./tryout-manager";

export const metadata: Metadata = { title: "Try Out & IRT" };

export default async function TryoutAdminPage() {
  await requireStaff();
  return <TryoutManager />;
}
