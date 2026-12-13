import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentActor, requireParticipant } from "@/server/auth/session";
import { getExamEntry } from "@/server/modules/exams/service";
import { ExamRoomLoader } from "./exam-room-loader";

export const metadata: Metadata = { title: "Ruang Ujian" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Parameter adalah id pendaftaran mapel. Hanya pemilik pendaftaran yang aktif yang bisa membukanya;
 * soal tidak dikirim di sini (hanya setelah server memulai ujian).
 */
export default async function UjianPage({ params }: { params: Promise<{ kode: string }> }) {
  await requireParticipant();
  const actor = await getCurrentActor();
  const { kode } = await params;
  if (!actor || !UUID.test(kode)) notFound();
  const entry = await getExamEntry(actor, kode);
  if (!entry) notFound();

  return <ExamRoomLoader entry={entry} />;
}
