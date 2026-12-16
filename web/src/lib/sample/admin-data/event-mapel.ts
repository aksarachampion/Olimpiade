// DATA CONTOH: event-mapel "Aksara Champion Desember 2026" untuk modul
// Bank Soal, Penilaian, Ranking, dan Sertifikat (panel admin).
// Deterministik — memakai PRNG ber-seed, tanpa Math.random / Date.now.

export const EVENT_NAME = "Aksara Champion Desember 2026";
export const EVENT_CODE = "ACDES26";

/** "Sekarang" versi data demo: kondisi setelah ujian 27–29 Des 2026. */
export const DEMO_NOW = "2026-12-30T09:00:00+07:00";

export type Level = "SD/MI" | "SMP/MTs" | "SMA/SMK" | "Perguruan Tinggi";
export const LEVELS: Level[] = ["SD/MI", "SMP/MTs", "SMA/SMK", "Perguruan Tinggi"];

const SD_SMP = ["Bahasa Indonesia", "Bahasa Inggris", "Matematika", "IPA", "IPS", "Pancasila"];
const SMA = [
  "Bahasa Indonesia",
  "Bahasa Inggris",
  "Matematika",
  "Fisika",
  "Kimia",
  "Biologi",
  "Ekonomi",
  "Sejarah",
  "Geografi",
  "Sosiologi",
];

/** Mapel per jenjang (WV-04, PDF A4). */
export const SUBJECTS_BY_LEVEL: Record<Level, string[]> = {
  "SD/MI": SD_SMP,
  "SMP/MTs": SD_SMP,
  "SMA/SMK": SMA,
  "Perguruan Tinggi": [...SMA, "Penalaran"],
};

export const levelShort: Record<Level, string> = {
  "SD/MI": "SD",
  "SMP/MTs": "SMP",
  "SMA/SMK": "SMA",
  "Perguruan Tinggi": "PT",
};

/* ------------------------------------------------------------------ */
/* Scoring rule kerja (WV-18)                                          */
/* ------------------------------------------------------------------ */

export type Difficulty = "EASY" | "MEDIUM" | "HARD" | "VERY_HARD";
export const DIFFICULTIES: Difficulty[] = ["EASY", "MEDIUM", "HARD", "VERY_HARD"];

export const difficultyLabel: Record<Difficulty, string> = {
  EASY: "Mudah",
  MEDIUM: "Sedang",
  HARD: "Sulit",
  VERY_HARD: "Sangat sulit",
};

export const SCORING_RULE: { difficulty: Difficulty; from: number; to: number; count: number; points: number }[] = [
  { difficulty: "EASY", from: 1, to: 9, count: 9, points: 2 },
  { difficulty: "MEDIUM", from: 10, to: 17, count: 8, points: 3 },
  { difficulty: "HARD", from: 18, to: 24, count: 7, points: 4 },
  { difficulty: "VERY_HARD", from: 25, to: 30, count: 6, points: 5 },
];

export const QUESTION_COUNT = 30;
export const MAX_POINTS = SCORING_RULE.reduce((s, r) => s + r.count * r.points, 0); // 100

export const pointsOf = (d: Difficulty) => SCORING_RULE.find((r) => r.difficulty === d)!.points;

/** Tingkat kesulitan wajib untuk nomor soal 1–30. */
export function difficultyForNumber(n: number): Difficulty {
  return SCORING_RULE.find((r) => n >= r.from && n <= r.to)!.difficulty;
}

/* ------------------------------------------------------------------ */
/* Event-mapel                                                         */
/* ------------------------------------------------------------------ */

export type EventSubject = {
  id: string;
  code: string;
  level: Level;
  subject: string;
  /** Mulai jendela ujian. */
  windowStart: string;
  windowEnd: string;
  durationMin: number;
  registered: number;
  /** Jumlah sesi yang dikumpulkan (manual/otomatis). */
  submitted: number;
};

export const EVENT_SUBJECTS: EventSubject[] = [
  { id: "em-sd-mat", code: "SD-MAT", level: "SD/MI", subject: "Matematika", windowStart: "2026-12-27T08:00:00+07:00", windowEnd: "2026-12-27T10:30:00+07:00", durationMin: 120, registered: 104, submitted: 96 },
  { id: "em-sd-ipa", code: "SD-IPA", level: "SD/MI", subject: "IPA", windowStart: "2026-12-27T13:00:00+07:00", windowEnd: "2026-12-27T15:30:00+07:00", durationMin: 120, registered: 79, submitted: 72 },
  { id: "em-smp-mat", code: "SMP-MAT", level: "SMP/MTs", subject: "Matematika", windowStart: "2026-12-28T08:00:00+07:00", windowEnd: "2026-12-28T10:30:00+07:00", durationMin: 120, registered: 141, submitted: 128 },
  { id: "em-smp-ipa", code: "SMP-IPA", level: "SMP/MTs", subject: "IPA", windowStart: "2026-12-28T13:00:00+07:00", windowEnd: "2026-12-28T15:30:00+07:00", durationMin: 120, registered: 93, submitted: 84 },
  { id: "em-sma-mat", code: "SMA-MAT", level: "SMA/SMK", subject: "Matematika", windowStart: "2026-12-27T08:00:00+07:00", windowEnd: "2026-12-27T10:30:00+07:00", durationMin: 120, registered: 178, submitted: 164 },
  { id: "em-sma-fis", code: "SMA-FIS", level: "SMA/SMK", subject: "Fisika", windowStart: "2026-12-27T13:00:00+07:00", windowEnd: "2026-12-27T15:30:00+07:00", durationMin: 120, registered: 97, submitted: 88 },
  { id: "em-sma-kim", code: "SMA-KIM", level: "SMA/SMK", subject: "Kimia", windowStart: "2026-12-28T08:00:00+07:00", windowEnd: "2026-12-28T10:30:00+07:00", durationMin: 120, registered: 71, submitted: 64 },
  { id: "em-sma-bio", code: "SMA-BIO", level: "SMA/SMK", subject: "Biologi", windowStart: "2026-12-28T13:00:00+07:00", windowEnd: "2026-12-28T15:30:00+07:00", durationMin: 120, registered: 76, submitted: 70 },
  { id: "em-sma-ing", code: "SMA-ING", level: "SMA/SMK", subject: "Bahasa Inggris", windowStart: "2026-12-29T08:00:00+07:00", windowEnd: "2026-12-29T10:30:00+07:00", durationMin: 120, registered: 121, submitted: 112 },
  { id: "em-pt-pnr", code: "PT-PNR", level: "Perguruan Tinggi", subject: "Penalaran", windowStart: "2026-12-29T13:00:00+07:00", windowEnd: "2026-12-29T15:00:00+07:00", durationMin: 90, registered: 53, submitted: 48 },
];

export const eventSubjectById = (id: string) => EVENT_SUBJECTS.find((e) => e.id === id)!;
export const eventSubjectLabel = (e: EventSubject) => `${e.subject} · ${e.level}`;

/* ------------------------------------------------------------------ */
/* PRNG & data peserta                                                 */
/* ------------------------------------------------------------------ */

function hashSeed(s: string) {
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

/** PRNG deterministik (mulberry32) dari seed teks. */
export function rng(seed: string) {
  let a = hashSeed(seed);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = [
  "Aditya", "Aisyah", "Alya", "Anisa", "Arif", "Bagas", "Bunga", "Cahya", "Dafa", "Dewi",
  "Dimas", "Fadhil", "Fajar", "Farah", "Gilang", "Hana", "Ilham", "Intan", "Kevin", "Kirana",
  "Laras", "Made", "Nabila", "Naufal", "Nayla", "Putu", "Raka", "Rania", "Rizky", "Salsa",
  "Satria", "Syifa", "Tegar", "Wayan", "Yoga", "Zahra", "Zidan", "Ketut", "Nadia", "Yusuf",
];
const LAST = [
  "Pratama", "Saputra", "Lestari", "Wijaya", "Nugroho", "Hidayat", "Siregar", "Nasution", "Simanjuntak", "Purnomo",
  "Rahmawati", "Kusuma", "Santoso", "Wibowo", "Halim", "Sembiring", "Manurung", "Putri", "Ramadhan", "Firmansyah",
  "Setiawan", "Hakim", "Utami", "Anggraini", "Suryadi", "Tanjung", "Harahap", "Sinaga", "Pohan", "Mahendra",
];

const CITIES: { city: string; province: string }[] = [
  { city: "Medan", province: "Sumatera Utara" },
  { city: "Padang", province: "Sumatera Barat" },
  { city: "Pekanbaru", province: "Riau" },
  { city: "Palembang", province: "Sumatera Selatan" },
  { city: "Bandar Lampung", province: "Lampung" },
  { city: "Jakarta Selatan", province: "DKI Jakarta" },
  { city: "Jakarta Timur", province: "DKI Jakarta" },
  { city: "Bandung", province: "Jawa Barat" },
  { city: "Bogor", province: "Jawa Barat" },
  { city: "Semarang", province: "Jawa Tengah" },
  { city: "Surakarta", province: "Jawa Tengah" },
  { city: "Yogyakarta", province: "DI Yogyakarta" },
  { city: "Surabaya", province: "Jawa Timur" },
  { city: "Malang", province: "Jawa Timur" },
  { city: "Denpasar", province: "Bali" },
  { city: "Mataram", province: "Nusa Tenggara Barat" },
  { city: "Kupang", province: "Nusa Tenggara Timur" },
  { city: "Pontianak", province: "Kalimantan Barat" },
  { city: "Balikpapan", province: "Kalimantan Timur" },
  { city: "Banjarmasin", province: "Kalimantan Selatan" },
  { city: "Makassar", province: "Sulawesi Selatan" },
  { city: "Manado", province: "Sulawesi Utara" },
  { city: "Palu", province: "Sulawesi Tengah" },
  { city: "Ambon", province: "Maluku" },
  { city: "Jayapura", province: "Papua" },
];

const SCHOOL_PREFIX: Record<Level, string[]> = {
  "SD/MI": ["SD Negeri", "SD Muhammadiyah", "MI Negeri", "SD Islam Terpadu"],
  "SMP/MTs": ["SMP Negeri", "MTs Negeri", "SMP Kristen", "SMP Islam Al-Azhar"],
  "SMA/SMK": ["SMA Negeri", "SMK Negeri", "MAN", "SMA Kristen"],
  "Perguruan Tinggi": ["Universitas", "Institut Teknologi", "Politeknik Negeri", "Universitas Islam"],
};

export type Person = { name: string; school: string; city: string; province: string };

/** Daftar peserta deterministik per event-mapel. */
export function peopleFor(seed: string, level: Level, count: number): Person[] {
  const r = rng(`people:${seed}`);
  const pick = <T,>(arr: T[]) => arr[Math.floor(r() * arr.length)];
  const used = new Set<string>();
  const out: Person[] = [];
  while (out.length < count) {
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    if (used.has(name) && used.size < FIRST.length * LAST.length - 1) continue;
    used.add(name);
    const loc = pick(CITIES);
    const prefix = pick(SCHOOL_PREFIX[level]);
    const school =
      level === "Perguruan Tinggi"
        ? `${prefix} ${loc.city}`
        : `${prefix} ${1 + Math.floor(r() * 12)} ${loc.city}`;
    out.push({ name, school, ...loc });
  }
  return out;
}

/** Tambah hari ke ISO (+07:00) — aman untuk SSR karena murni aritmetika. */
export function addDaysIso(iso: string, days: number) {
  const d = new Date(new Date(iso).getTime() + days * 86400000);
  // format ulang ke +07:00
  const wib = new Date(d.getTime() + 7 * 3600000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${wib.getUTCFullYear()}-${p(wib.getUTCMonth() + 1)}-${p(wib.getUTCDate())}T${p(wib.getUTCHours())}:${p(wib.getUTCMinutes())}:00+07:00`;
}

/** Durasi ms → "1j 02m 05d" / "58m 12d". */
export function fmtDuration(ms: number) {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}j ${p(m)}m ${p(sec)}d` : `${m}m ${p(sec)}d`;
}
