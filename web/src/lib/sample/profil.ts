// DATA CONTOH halaman Profil & Pengaturan Akun (belum terhubung ke backend).
// Field mengikuti FSD C.3 M-03 (Ubah Profil) dan FC-02 (registrasi).
// Daftar jenjang PROVISIONAL (WV-03 / DEC-16); nantinya dari master data M-04.

export type JenjangId = "SD" | "SMP" | "SMA" | "PT";

export const jenjangOptions: Array<{
  id: JenjangId;
  label: string;
  /** Label field kelas: "Kelas" untuk sekolah, "Semester" untuk PT. */
  gradeLabel: string;
  grades: string[];
}> = [
  {
    id: "SD",
    label: "SD/MI",
    gradeLabel: "Kelas",
    grades: ["1", "2", "3", "4", "5", "6"],
  },
  { id: "SMP", label: "SMP/MTs", gradeLabel: "Kelas", grades: ["7", "8", "9"] },
  {
    id: "SMA",
    label: "SMA/SMK",
    gradeLabel: "Kelas",
    grades: ["10", "11", "12"],
  },
  {
    id: "PT",
    label: "Perguruan Tinggi",
    gradeLabel: "Semester",
    grades: Array.from({ length: 14 }, (_, i) => String(i + 1)),
  },
];

export type ProfileData = {
  fullName: string;
  gender: "MALE" | "FEMALE" | "";
  address: string;
  whatsapp: string;
  school: string;
  jenjang: JenjangId | "";
  grade: string;
};

/** Profil contoh: sengaja belum lengkap (kelas kosong) untuk memperlihatkan indikator. */
export const sampleProfile: Omit<ProfileData, "fullName"> = {
  gender: "",
  address: "Jl. Melati No. 12, RT 03/RW 05, Kel. Sukamaju, Kec. Cibeunying, Kota Bandung, Jawa Barat 40121",
  whatsapp: "081234567890",
  school: "SMAN 3 Bandung",
  jenjang: "SMA",
  grade: "",
};

export const sampleMemberSince = "Agustus 2026";

/** Informasi persetujuan data (DEC-27, RECOMMENDED). */
export const sampleConsent = {
  privacyAcceptedAt: "14 Agustus 2026, 19.42 WIB",
  policyVersion: "Kebijakan Privasi v1.0 (draf)",
  guardianRequired: false,
};
