import type { Metadata } from "next";
import { BankManager } from "./bank-manager";

export const metadata: Metadata = { title: "Bank Soal" };

/** UI-ADM-09 — Bank Soal: tulis, impor CSV, tinjau, setujui, anulir soal (data asli dari modul questions). */
export default function BankSoalPage() {
  return <BankManager />;
}
