import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { requireParticipant } from "@/server/auth/session";
import { NotificationCenter } from "./notification-center";

export const metadata: Metadata = { title: "Notifikasi" };

export default async function NotifikasiPage() {
  await requireParticipant();

  return (
    <>
      <PageHeader
        title="Notifikasi"
        subtitle="Kabar pendaftaran, pembayaran, jadwal ujian, dan hasil untukmu."
      />
      <NotificationCenter />
    </>
  );
}
