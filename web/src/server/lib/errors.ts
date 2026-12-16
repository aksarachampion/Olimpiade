import "server-only";
import { ZodError } from "zod";

/** Kode error standar (selaras API-Specification: format error seragam). */
export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "INVALID_STATE"
  | "WINDOW_CLOSED"
  | "RATE_LIMITED"
  | "PROVIDER_ERROR"
  | "INTERNAL";

const HTTP_STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 422,
  CONFLICT: 409,
  INVALID_STATE: 409,
  WINDOW_CLOSED: 409,
  RATE_LIMITED: 429,
  PROVIDER_ERROR: 502,
  INTERNAL: 500,
};

/** Error bisnis yang pesannya aman ditampilkan ke pengguna. */
export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "AppError";
  }

  get status() {
    return HTTP_STATUS[this.code];
  }
}

export const notFound = (what: string) => new AppError("NOT_FOUND", `${what} tidak ditemukan.`);
export const invalidState = (message: string) => new AppError("INVALID_STATE", message);

/** Hasil standar untuk server action (dipakai form di UI). */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; code: ErrorCode; error: string; fields?: Record<string, string> };

function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join(".") || "_";
      fields[key] ??= issue.message;
    }
    return new AppError("VALIDATION", "Periksa kembali isian Anda.", fields);
  }
  // Body JSON rusak/kosong dari request.json(): kesalahan klien, bukan error server.
  if (err instanceof SyntaxError) return new AppError("VALIDATION", "Format data yang dikirim tidak valid.");
  // Error Prisma yang umum dan aman dijelaskan (mis. ID di URL bukan UUID, baris sudah dihapus).
  const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : "";
  const text = err instanceof Error ? err.message : "";
  if (code === "P2025") return new AppError("NOT_FOUND", "Data tidak ditemukan atau sudah dihapus.");
  if (code === "P2002") return new AppError("CONFLICT", "Data dengan kode/nilai yang sama sudah ada.");
  // Transaksi melewati batas waktu (database lambat/jauh): tidak ada yang tersimpan, aman diulang.
  if (code === "P2028" || /Transaction (already closed|API error)|expired transaction/i.test(text)) {
    console.error("[server] transaksi melewati batas waktu", err);
    return new AppError("INTERNAL", "Server sedang lambat sehingga proses dibatalkan dan belum ada yang tersimpan. Coba lagi beberapa saat.");
  }
  if (code === "P2023" || code === "P2007" || /invalid input syntax for type uuid|Error creating UUID/i.test(text)) {
    return new AppError("NOT_FOUND", "Data tidak ditemukan (ID tidak valid).");
  }
  console.error("[server] error tak terduga", err);
  return new AppError("INTERNAL", "Terjadi kesalahan pada server. Coba lagi.");
}

/** Bungkus logika server action: error diubah jadi ActionResult, bukan crash. */
export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (err) {
    const e = toAppError(err);
    return { ok: false, code: e.code, error: e.message, fields: e.fields };
  }
}

/** Untuk route handler: ubah error menjadi Response JSON. */
export function errorResponse(err: unknown) {
  const e = toAppError(err);
  return Response.json(
    { error: { code: e.code, message: e.message, fields: e.fields } },
    { status: e.status },
  );
}
