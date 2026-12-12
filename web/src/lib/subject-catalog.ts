/**
 * Daftar resmi mata pelajaran per jenjang untuk event Aksara Champion.
 * Sumber yang sama dengan migration `20261212130000_subject_master_by_level`.
 * Dipakai untuk menyaring katalog di admin (agar mapel jenjang lain atau data contoh
 * tidak tampil) dan untuk menolak penyimpanan mapel di luar daftar.
 */
export type SubjectCatalogLevel = "SD" | "SMP" | "SMA" | "UNIVERSITAS";

const SMA_SUBJECTS = [
  "Bahasa Indonesia",
  "Bahasa Inggris",
  "Matematika",
  "Fisika",
  "Kimia",
  "Biologi",
  "Ekonomi",
  "Sosiologi",
  "Sejarah",
  "Geografi",
] as const;

export const SUBJECT_CATALOG: Record<SubjectCatalogLevel, readonly string[]> = {
  SD: ["Bahasa Indonesia", "Bahasa Inggris", "IPA", "IPS", "Matematika", "Pendidikan Pancasila"],
  SMP: ["Bahasa Indonesia", "Bahasa Inggris", "IPA", "IPS", "Matematika", "Pendidikan Pancasila"],
  SMA: SMA_SUBJECTS,
  UNIVERSITAS: [...SMA_SUBJECTS, "Penalaran Skolastik"],
};

export function isCatalogLevel(code: string): code is SubjectCatalogLevel {
  return Object.prototype.hasOwnProperty.call(SUBJECT_CATALOG, code);
}

/** true bila mapel dengan nama ini termasuk daftar resmi jenjang tersebut. */
export function isCatalogSubject(levelCode: string, name: string) {
  return isCatalogLevel(levelCode) && SUBJECT_CATALOG[levelCode].includes(name);
}

/**
 * Durasi ujian per mapel. Semua 120 menit, kecuali Penalaran Skolastik (Perguruan Tinggi)
 * yang memakai 90 menit sesuai konfigurasi mapel yang sudah ada. Dipakai server saat
 * jadwal disimpan dan saat sesi ujian dimulai, sehingga timer dan batas waktu server sama.
 */
export const SUBJECT_DURATION_OVERRIDES: Readonly<Record<string, number>> = { "Penalaran Skolastik": 90 };
export const DEFAULT_EXAM_DURATION_MINUTES = 120;
export function subjectDurationMinutes(name: string) {
  return SUBJECT_DURATION_OVERRIDES[name] ?? DEFAULT_EXAM_DURATION_MINUTES;
}
