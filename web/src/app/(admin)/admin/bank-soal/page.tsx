import type { Metadata } from "next";
import { getBankMeta, listBank } from "@/server/modules/questions/admin";
import { BankManager } from "./bank-manager";

export const metadata: Metadata = { title: "Bank Soal" };

/** UI-ADM-09 — Bank Soal: tulis, impor CSV, tinjau, setujui, anulir soal (data asli dari modul questions). */
export default async function BankSoalPage() {
  const [initialMeta, initialList] = await Promise.all([getBankMeta(), listBank({})]);
  return <BankManager initialMeta={initialMeta} initialList={initialList} />;
}
