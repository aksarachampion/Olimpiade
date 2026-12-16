/** Tipe data JSON dari /api/admin/questions & /api/admin/packages (dipakai Bank Soal dan Kelola Soal). */

export type Difficulty = "EASY" | "MEDIUM" | "HARD" | "VERY_HARD";
export type QuestionStatus = "DRAFT" | "REVIEW" | "APPROVED" | "ARCHIVED";

export type QuestionDto = {
  id: string;
  subjectId: string;
  subjectName: string;
  levelId: string;
  levelName: string;
  difficulty: Difficulty;
  status: QuestionStatus;
  version: number;
  content: string;
  /** Kunci gambar batang soal (lihat @/lib/question-media). */
  mediaFileKeys: string[];
  explanation: string | null;
  options: { label: string; content: string; isCorrect: boolean; mediaFileKey: string | null }[];
  isAnnulled: boolean;
  annulledReason: string | null;
  createdAt: string;
  updatedAt: string;
  packages: { competitionSubjectId: string; eventName: string; number: number; locked: boolean }[];
};

export type SubjectMeta = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  counts: Record<QuestionStatus, number>;
  approved: Record<Difficulty, number>;
};
export type LevelMeta = { id: string; code: string; name: string; isActive: boolean; subjects: SubjectMeta[] };

export const DIFFICULTIES: Difficulty[] = ["EASY", "MEDIUM", "HARD", "VERY_HARD"];

export const DIFF_LABEL: Record<Difficulty, string> = {
  EASY: "Mudah",
  MEDIUM: "Sedang",
  HARD: "Sulit",
  VERY_HARD: "Sangat sulit",
};

/** Kebutuhan soal per paket 30 nomor (aturan skor standar). */
export const DIFF_NEED: Record<Difficulty, number> = { EASY: 8, MEDIUM: 8, HARD: 8, VERY_HARD: 6 };

export const DIFF_TONE: Record<Difficulty, string> = {
  EASY: "bg-success-soft text-success",
  MEDIUM: "bg-brand-blue-soft text-brand-blue-deep",
  HARD: "bg-warning-soft text-warning",
  VERY_HARD: "bg-danger-soft text-danger",
};

export const STATUS_LABEL: Record<QuestionStatus, string> = {
  DRAFT: "Draf",
  REVIEW: "Ditinjau",
  APPROVED: "Disetujui",
  ARCHIVED: "Diarsipkan",
};

/** Sama dengan STATUS_FLOW di server (questions/service.ts). */
export const STATUS_NEXT: Record<QuestionStatus, QuestionStatus[]> = {
  DRAFT: ["REVIEW", "ARCHIVED"],
  REVIEW: ["APPROVED", "DRAFT", "ARCHIVED"],
  APPROVED: ["ARCHIVED", "REVIEW"],
  ARCHIVED: ["DRAFT"],
};

export const STATUS_ACTION: Record<QuestionStatus, string> = {
  DRAFT: "Kembalikan ke draf",
  REVIEW: "Ajukan tinjauan",
  APPROVED: "Setujui",
  ARCHIVED: "Arsipkan",
};

export type ApiError = { error?: { message?: string; fields?: Record<string, string> } | string };

export function errorText(body: ApiError, fallback: string) {
  if (typeof body.error === "string") return body.error;
  const fields = body.error?.fields ? Object.values(body.error.fields).join("; ") : "";
  return [body.error?.message, fields].filter(Boolean).join(" ") || fallback;
}
