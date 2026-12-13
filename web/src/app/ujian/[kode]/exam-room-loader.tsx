"use client";

import dynamic from "next/dynamic";
import type { ExamEntry } from "./exam-room";

// Ruang ujian hanya dirender di browser: hitung mundur memakai jam server + offset lokal.
const ExamRoom = dynamic(() => import("./exam-room").then((m) => m.ExamRoom), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-screen items-center justify-center p-6 text-sm font-semibold text-ink-muted" role="status">
      Menyiapkan ruang ujian…
    </div>
  ),
});

export function ExamRoomLoader({ entry }: { entry: ExamEntry }) {
  return <ExamRoom entry={entry} />;
}
