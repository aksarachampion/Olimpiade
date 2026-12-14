import type { Metadata } from "next";
import { NotConnected } from "@/components/admin/not-connected";

export const metadata: Metadata = { title: "Notifikasi" };

/** Tampilan lama (notification-manager.tsx, data contoh) belum disambungkan ke modul notifications. */
export default function AdminNotificationPage() {
  return (
    <NotConnected
      title="Notifikasi"
      what="Pengiriman notifikasi massal dari admin belum tersedia. Notifikasi in-app sudah terkirim otomatis saat pengumuman untuk peserta diterbitkan."
      related={[{ href: "/admin/pengumuman", label: "Buka Pengumuman" }]}
    />
  );
}
