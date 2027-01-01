import type { Metadata } from "next";
import { AffiliateManager } from "./affiliate-manager";

export const metadata: Metadata = { title: "Affiliate" };

export default function AffiliatePage() {
  return <AffiliateManager />;
}
