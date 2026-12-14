import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { requireParticipant } from "@/server/auth/session";
import { LivePaymentHistory } from "./live-payment-history";

export const metadata: Metadata = { title: "Pembayaran" };

/**
 * UI peserta: riwayat & status pembayaran (pendaftaran VIP + tambah mapel).
 * DEMO: data dari localStorage. Versi asli memakai payments/service.ts → listMyPayments.
 */
export default async function PembayaranPage() {
  await requireParticipant();
  return (
    <>
      <PageHeader
        title="Pembayaran"
        subtitle="Bayar tagihan lewat QRIS, unggah bukti transfer, lalu pantau status verifikasinya di sini."
        showSearch={false}
      />
      <LivePaymentHistory />
    </>
  );
}
