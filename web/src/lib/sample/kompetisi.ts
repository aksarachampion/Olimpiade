// DATA CONTOH halaman Kompetisi Saya (belum terhubung ke backend).

export const readySubject = {
  code: "MAT",
  slug: "mat",
  name: "Matematika",
  window: "Sab, 27 Des · dapat dimulai 08.00–08.30 WIB",
  questions: 30,
  durationMinutes: 120,
};

export const upcomingSubjects = [
  { code: "FIS", name: "Fisika", when: "Sab, 27 Des · 13.00 WIB" },
  { code: "KIM", name: "Kimia", when: "Min, 28 Des · 08.00 WIB" },
  { code: "BIO", name: "Biologi", when: "Min, 28 Des · 13.00 WIB" },
  { code: "ING", name: "Bahasa Inggris", when: "Sen, 29 Des · 08.00 WIB" },
];

/** Mapel yang dipilih saat daftar VIP (5 mapel = Rp30.000). */
export const baseSubjectNames = [readySubject.name, ...upcomingSubjects.map((s) => s.name)];

export const questionComposition = [
  { range: "No. 1–8", level: "Easy", points: 2 },
  { range: "No. 9–16", level: "Medium", points: 3 },
  { range: "No. 17–24", level: "Hard", points: 4 },
  { range: "No. 25–30", level: "Very Hard", points: 5 },
];

export const deviceChecks = [
  { title: "Koneksi internet stabil", note: "Latensi ke server baik" },
  { title: "Browser didukung", note: "Chrome versi terbaru" },
  { title: "Jam perangkat sesuai", note: "Selisih dengan server < 2 detik" },
];

export const examRules = [
  "Ujian dimulai otomatis: tepat di jam mulai bila kamu sudah di ruang ujian, atau saat kamu membuka ruang ujian bila masuk setelahnya. Timer tidak dapat dijeda.",
  "Jawaban tersimpan otomatis setiap kali kamu memilih opsi.",
  "Jika koneksi terputus, buka kembali halaman ujian untuk melanjutkan.",
  "Keluar dari halaman ujian akan tercatat oleh sistem.",
  "Ujian dikumpulkan otomatis saat waktu habis.",
];
