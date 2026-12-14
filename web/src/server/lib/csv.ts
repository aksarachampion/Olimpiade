import "server-only";

/** Nilai sel CSV yang didukung. null/undefined → sel kosong. */
export type CsvCell = string | number | bigint | boolean | Date | null | undefined;

/** Karakter awal yang membuat Excel/Sheets menafsirkan sel sebagai rumus (CSV injection). */
const FORMULA_START = /^[=+\-@\t\r]/;

/** Tanggal → "YYYY-MM-DD HH:mm" WIB (Asia/Jakarta, UTC+7 tanpa DST). */
export function csvDate(value: Date | null | undefined, withTime = true): string {
  if (!value) return "";
  const wib = new Date(value.getTime() + 7 * 3600_000).toISOString();
  return withTime ? `${wib.slice(0, 10)} ${wib.slice(11, 16)}` : wib.slice(0, 10);
}

/**
 * Satu sel CSV: angka ditulis apa adanya; teks yang diawali = + - @ (atau tab/CR)
 * diberi awalan ' agar tidak dieksekusi sebagai rumus, lalu dikutip bila perlu.
 */
export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  let text = value instanceof Date ? csvDate(value) : value;
  if (FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n;]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Susun dokumen CSV (UTF-8 dengan BOM supaya Excel membaca huruf non-ASCII dengan benar). */
export function toCsv(headers: string[], rows: CsvCell[][]): string {
  const lines = [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))];
  return "﻿" + lines.join("\r\n") + "\r\n";
}

/** Response unduhan CSV. `filename` tanpa ekstensi, hanya huruf/angka/-/_. */
export function csvResponse(filename: string, headers: string[], rows: CsvCell[][]): Response {
  const safe = filename.replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 120) || "ekspor";
  return new Response(toCsv(headers, rows), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safe}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
