import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { JalurManager } from "./jalur-manager";

export const metadata: Metadata = { title: "Jalur Gratis & VIP" };

export default async function JalurPage() {
  await requireStaff();
  return <JalurManager />;
}
