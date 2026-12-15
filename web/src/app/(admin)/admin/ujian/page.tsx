import type { Metadata } from "next";
import { ExamManager } from "./exam-manager";

export const metadata: Metadata = { title: "Manajemen Ujian" };

// UI-ADM-11 — Exam Management (PANITIA, SUPER_ADMIN; perpanjangan waktu, buka kunci perangkat & reset sesi untuk PANITIA/SUPER_ADMIN, dicek di server).
export default function UjianPage() {
  return <ExamManager />;
}
