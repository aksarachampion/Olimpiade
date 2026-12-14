import type { Metadata } from "next";
import { NotConnected } from "@/components/admin/not-connected";

export const metadata: Metadata = { title: "Laporan & Ekspor" };

/** UI-ADM-19 — Reports & Export. Tampilan lama (laporan-client.tsx, data contoh) belum disambungkan ke data server. */
export default function LaporanPage() {
  return (
    <NotConnected
      title="Laporan & Ekspor"
      what="Laporan gabungan belum tersedia. Sementara itu, setiap tabel admin (peserta, pendaftaran, pembayaran, dll.) punya tombol Ekspor CSV."
      related={[
        { href: "/admin/peserta", label: "Peserta" },
        { href: "/admin/pendaftaran", label: "Pendaftaran" },
        { href: "/admin/pembayaran", label: "Pembayaran" },
      ]}
    />
  );
}
