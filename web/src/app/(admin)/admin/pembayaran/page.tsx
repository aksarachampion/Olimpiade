import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/session";
import { PageHeader } from "@/components/layout/page-header";
import { PaymentReviewManager } from "./payment-review-manager";
import { ExpiredCaseManager } from "./expired-case-manager";

export const metadata: Metadata = { title: "Manajemen Pembayaran" };

/** UI-ADM-08 — Payment management; staff authorization is enforced by the Admin layout and APIs. */
export default async function PembayaranPage() {
  await requireStaff();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Manajemen Pembayaran" subtitle="Tinjau transaksi QRIS, bukti pembayaran, dan laporan tagihan kedaluwarsa." showBack={false} />
      <PaymentReviewManager />
      <ExpiredCaseManager />
    </div>
  );
}
