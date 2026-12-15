/**
 * Impor soal dari CSV (Bank Soal). Murni tanpa dependensi agar bisa dipakai di
 * browser dan diuji dengan `node --experimental-strip-types`.
 *
 * Kolom template: tingkat, soal, opsi_a … opsi_e, kunci, pembahasan.
 * Satu berkas = satu mapel-jenjang (dipilih di layar impor).
 * CSV hanya memuat teks: gambar soal/opsi ditambahkan setelah impor lewat editor
 * Bank Soal (lihat @/lib/question-media).
 */

export type CsvDifficulty = "EASY" | "MEDIUM" | "HARD" | "VERY_HARD";

export type CsvQuestionRow = {
  /** Nomor baris di berkas (baris 1 = header). */
  line: number;
  difficulty: CsvDifficulty;
  content: string;
  explanation?: string;
  options: { label: string; content: string; isCorrect: boolean }[];
};

export type CsvRowError = { line: number; message: string };

export const CSV_HEADERS = ["tingkat", "soal", "opsi_a", "opsi_b", "opsi_c", "opsi_d", "opsi_e", "kunci", "pembahasan"] as const;

const DIFFICULTY_ALIASES: Record<string, CsvDifficulty> = {
  easy: "EASY",
  mudah: "EASY",
  "1": "EASY",
  medium: "MEDIUM",
  sedang: "MEDIUM",
  "2": "MEDIUM",
  hard: "HARD",
  sulit: "HARD",
  sukar: "HARD",
  "3": "HARD",
  very_hard: "VERY_HARD",
  "very hard": "VERY_HARD",
  "sangat sulit": "VERY_HARD",
  sangat_sulit: "VERY_HARD",
  "sangat sukar": "VERY_HARD",
  "4": "VERY_HARD",
};

export function parseDifficulty(value: string): CsvDifficulty | null {
  return DIFFICULTY_ALIASES[value.trim().toLowerCase().replace(/\s+/g, " ")] ?? null;
}

/** Tebak pemisah: Excel berbahasa Indonesia sering menyimpan CSV dengan titik koma. */
function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const semi = count(";");
  const comma = count(",");
  const tab = count("\t");
  if (tab > semi && tab > comma) return "\t";
  return semi > comma ? ";" : ",";
}

/** Parser CSV RFC 4180: kutip ganda, "" di dalam kutip, baris baru di dalam sel. */
export function parseCsv(input: string, delimiter?: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const sep = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/**
 * Ubah isi CSV menjadi baris soal + daftar galat per baris. Pemeriksaan di sini hanya
 * bentuk data; server tetap memvalidasi ulang (mapel, duplikat, panjang teks).
 */
export function csvToQuestions(text: string): { rows: CsvQuestionRow[]; errors: CsvRowError[] } {
  const table = parseCsv(text);
  const errors: CsvRowError[] = [];
  const rows: CsvQuestionRow[] = [];
  if (!table.length) return { rows, errors: [{ line: 1, message: "Berkas kosong." }] };

  const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const col = (name: string) => header.indexOf(name);
  const missing = ["tingkat", "soal", "opsi_a", "opsi_b", "kunci"].filter((h) => col(h) < 0);
  if (missing.length) {
    return { rows, errors: [{ line: 1, message: `Kolom wajib tidak ada: ${missing.join(", ")}. Gunakan template CSV.` }] };
  }

  for (let r = 1; r < table.length; r++) {
    const line = r + 1;
    const cells = table[r];
    const get = (name: string) => {
      const i = col(name);
      return i < 0 ? "" : (cells[i] ?? "").trim();
    };
    if (cells.every((c) => c.trim() === "")) continue;

    const problems: string[] = [];
    const difficulty = parseDifficulty(get("tingkat"));
    if (!difficulty) problems.push(`tingkat "${get("tingkat")}" tidak dikenal (pakai Mudah/Sedang/Sulit/Sangat sulit)`);
    const content = get("soal");
    if (content.length < 5) problems.push("isi soal kosong atau terlalu pendek");

    const options: CsvQuestionRow["options"] = [];
    let gap = false;
    for (const label of ["A", "B", "C", "D", "E"]) {
      const value = get(`opsi_${label.toLowerCase()}`);
      if (!value) {
        gap = true;
        continue;
      }
      if (gap) problems.push(`opsi ${label} terisi padahal opsi sebelumnya kosong`);
      options.push({ label, content: value, isCorrect: false });
    }
    if (options.length < 4) problems.push("minimal 4 opsi (A–D)");

    const key = get("kunci").toUpperCase().replace(/[^A-E]/g, "");
    if (key.length !== 1) problems.push(`kunci "${get("kunci")}" harus satu huruf A–E`);
    else {
      const target = options.find((o) => o.label === key);
      if (!target) problems.push(`kunci ${key} menunjuk opsi yang kosong`);
      else target.isCorrect = true;
    }

    if (problems.length) {
      errors.push({ line, message: problems.join("; ") });
      continue;
    }
    const explanation = get("pembahasan");
    rows.push({ line, difficulty: difficulty!, content, explanation: explanation || undefined, options });
  }
  if (!rows.length && !errors.length) errors.push({ line: 2, message: "Tidak ada baris soal di bawah header." });
  return { rows, errors };
}

const quote = (v: string) => (/[",\n\r;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Template CSV yang bisa dibuka di Excel / Google Sheets. */
export function questionCsvTemplate(): string {
  const sample = [
    ["Mudah", "Hasil dari 12 + 15 adalah ...", "25", "26", "27", "28", "", "C", "12 + 15 = 27"],
    ["Sedang", "Sebuah persegi memiliki keliling 36 cm. Luas persegi tersebut adalah ...", "36 cm²", "72 cm²", "81 cm²", "144 cm²", "", "C", "Sisi = 36 : 4 = 9 cm, luas = 9 × 9 = 81 cm²"],
    ["Sulit", "Jika 2x + 3 = 11, maka nilai 3x − 2 adalah ...", "8", "10", "12", "14", "16", "B", "x = 4, sehingga 3(4) − 2 = 10"],
    ["Sangat sulit", "Contoh soal sangat sulit (boleh beberapa baris; bungkus dengan tanda kutip).", "Opsi A", "Opsi B", "Opsi C", "Opsi D", "Opsi E", "E", ""],
  ];
  return [CSV_HEADERS.join(","), ...sample.map((r) => r.map(quote).join(","))].join("\r\n") + "\r\n";
}
