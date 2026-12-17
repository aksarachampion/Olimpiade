import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { LeaderboardManager } from "./leaderboard-manager";

export const metadata: Metadata = { title: "Kelola Leaderboard" };

export default async function LeaderboardPage() {
  await requireStaff();
  return <LeaderboardManager />;
}
