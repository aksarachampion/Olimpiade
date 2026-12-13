import type { ExamSession } from "./exam-types";

export type { ExamWindow } from "./exam-types";

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Batas akhir sesi (HH:MM WIB) dari server, sudah termasuk perpanjangan. */
export function deadline(s: ExamSession) {
  return s.deadlineAt;
}

/** Sisa menit sesi berjalan relatif ke jam server (HH:MM WIB). */
export function remaining(s: ExamSession, clock: string) {
  if (s.status !== "IN_PROGRESS" || !s.deadlineAt) return null;
  return toMin(s.deadlineAt) - toMin(clock);
}

/** Ambil ringkasan dari server. Dipakai untuk muat awal dan pembaruan berkala. */
export async function fetchExamOverview(signal?: AbortSignal) {
  const res = await fetch("/api/admin/exams/overview", { cache: "no-store", signal });
  const body = (await res.json().catch(() => null)) as
    | { error?: { message?: string } }
    | import("./exam-types").ExamOverview
    | null;
  if (!res.ok || !body || !("windows" in body)) {
    throw new Error((body && "error" in body && body.error?.message) || "Gagal memuat data ujian.");
  }
  return body;
}

export type { ExamSession };
