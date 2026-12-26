import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { RewardManager } from "./reward-manager";

export const metadata: Metadata = { title: "Big & Main Reward" };

export default async function HadiahPage() {
  await requireStaff();
  return <RewardManager />;
}
