// Mengisi data master awal: jenjang, mata pelajaran, satu event contoh beserta
// jadwal mapel, aturan skor, syarat jalur Gratis, dan template sertifikat.
// Aman dijalankan berulang (upsert berdasarkan kode/slug).
// Pemakaian: npm run db:seed:master
//
// Angka-angka di sini mengikuti nilai kerja dokumen (PROVISIONAL):
// VIP Rp30.000 (DEC-02), 30 soal (DEC-03), komposisi 9/8/7/6 bobot 2/3/4/5 (total 100 poin),
// durasi 120 menit (DEC-05). Ubah lewat panel admin setelah client memutuskan.
import { randomBytes } from "node:crypto";
import pg from "pg";

for (const envFile of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(envFile);
  } catch {
    // Gunakan environment yang tersedia bila file lokal tidak ada.
  }
}
if (process.env.NODE_ENV === "production") {
  console.error("Seeder master berisi konfigurasi event provisional dan tidak boleh dijalankan di production.");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("Isi DATABASE_URL di .env.local, .env, atau environment sistem.");
  process.exit(1);
}

/** UUID v7 (berurutan waktu), sama seperti default Prisma uuid(7). */
function uuidv7() {
  const b = randomBytes(16);
  const ts = BigInt(Date.now());
  for (let i = 0; i < 6; i++) b[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const LEVELS = [
  { code: "SD", name: "SD/MI", sort: 1 },
  { code: "SMP", name: "SMP/MTs", sort: 2 },
  { code: "SMA", name: "SMA/MA/SMK", sort: 3 },
  { code: "UNIVERSITAS", name: "Universitas", sort: 4 },
];

const SUBJECTS = {
  // Daftar sesuai spesifikasi Aksara Champion (sama dengan migration 20261212130000_subject_master_by_level).
  SD: [["BIN", "Bahasa Indonesia"], ["BIG", "Bahasa Inggris"], ["IPA", "IPA"], ["IPS", "IPS"], ["MAT", "Matematika"], ["PPC", "Pendidikan Pancasila"]],
  SMP: [["BIN", "Bahasa Indonesia"], ["BIG", "Bahasa Inggris"], ["IPA", "IPA"], ["IPS", "IPS"], ["MAT", "Matematika"], ["PPC", "Pendidikan Pancasila"]],
  SMA: [["BIN", "Bahasa Indonesia"], ["BIG", "Bahasa Inggris"], ["FIS", "Fisika"], ["KIM", "Kimia"], ["BIO", "Biologi"], ["EKO", "Ekonomi"], ["SOS", "Sosiologi"], ["SEJ", "Sejarah"], ["GEO", "Geografi"], ["MAT", "Matematika"]],
  UNIVERSITAS: [["BIN", "Bahasa Indonesia"], ["BIG", "Bahasa Inggris"], ["FIS", "Fisika"], ["KIM", "Kimia"], ["BIO", "Biologi"], ["EKO", "Ekonomi"], ["SOS", "Sosiologi"], ["SEJ", "Sejarah"], ["GEO", "Geografi"], ["PSK", "Penalaran Skolastik"], ["MAT", "Matematika"]],
};

// Jadwal ujian contoh (WIB): 27–29 Desember 2026, dua sesi per hari.
const SLOTS = [
  "2026-12-27T08:00:00+07:00",
  "2026-12-27T13:00:00+07:00",
  "2026-12-28T08:00:00+07:00",
  "2026-12-28T13:00:00+07:00",
  "2026-12-29T08:00:00+07:00",
  "2026-12-29T13:00:00+07:00",
];

const SCORING = [
  { difficulty: "EASY", from: 1, to: 9, points: 2 },
  { difficulty: "MEDIUM", from: 10, to: 17, points: 3 },
  { difficulty: "HARD", from: 18, to: 24, points: 4 },
  { difficulty: "VERY_HARD", from: 25, to: 30, points: 5 },
];

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query("BEGIN");

  const levelId = {};
  for (const l of LEVELS) {
    const { rows } = await client.query(
      `INSERT INTO education_levels (id, code, name, sort_order, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, true, now(), now())
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, sort_order = EXCLUDED.sort_order, updated_at = now()
       RETURNING id`,
      [uuidv7(), l.code, l.name, l.sort],
    );
    levelId[l.code] = rows[0].id;
  }

  const subjectId = {};
  for (const [level, list] of Object.entries(SUBJECTS)) {
    for (const [i, [code, name]] of list.entries()) {
      const { rows } = await client.query(
        `INSERT INTO subjects (id, education_level_id, code, name, sort_order, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, true, now(), now())
         ON CONFLICT (education_level_id, code) DO UPDATE SET name = EXCLUDED.name, sort_order = EXCLUDED.sort_order, updated_at = now()
         RETURNING id`,
        [uuidv7(), levelId[level], `AC-${level}-${code}`, name, i + 1],
      );
      subjectId[`${level}:${code}`] = rows[0].id;
    }
  }

  const { rows: comp } = await client.query(
    `INSERT INTO competitions (id, slug, name, description, status,
        registration_open_at, registration_close_at, event_start_at, event_end_at, result_announce_at,
        vip_price, vip_included_subjects, vip_extra_subject_price, max_subjects_free, max_subjects_vip, free_registration_mode,
        free_registration_enabled, vip_registration_enabled, terms_text, payment_expiry_minutes, created_at, updated_at)
     VALUES ($1, 'aksara-champion-2026', 'Aksara Champion 2026', 'Olimpiade online nasional untuk berbagai jenjang pendidikan.', 'PUBLISHED',
        '2026-12-01T00:00:00+07:00', '2026-12-24T23:59:00+07:00', '2026-12-27T08:00:00+07:00', '2026-12-29T17:00:00+07:00', '2026-12-30T10:00:00+07:00',
        30000, 5, 10000, 5, 10, 'REVIEW', true, true,
        'Biaya pendaftaran VIP tidak dapat dikembalikan (tanpa refund).', 60, now(), now())
     ON CONFLICT (slug) DO UPDATE SET updated_at = now()
     RETURNING id`,
    [uuidv7()],
  );
  const competitionId = comp[0].id;

  for (const [level, list] of Object.entries(SUBJECTS)) {
    for (const [i, [code]] of list.entries()) {
      const start = new Date(SLOTS[i % SLOTS.length]);
      const isReasoning = code === "PNL";
      const duration = isReasoning ? 90 : 120;
      const startClose = new Date(start.getTime() + 15 * 60_000); // toleransi mulai 15 menit (DEC-11)
      const windowEnd = new Date(startClose.getTime() + duration * 60_000);
      await client.query(
        `INSERT INTO competition_subjects (id, competition_id, subject_id, window_start_at, start_close_at, window_end_at,
            duration_minutes, question_count, package_status, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 30, 'DRAFT', 'SCHEDULED', now(), now())
         ON CONFLICT (competition_id, subject_id) DO NOTHING`,
        [uuidv7(), competitionId, subjectId[`${level}:${code}`], start, startClose, windowEnd, duration],
      );
    }
  }

  for (const r of SCORING) {
    await client.query(
      `INSERT INTO scoring_rules (id, competition_id, difficulty, number_from, number_to, question_count, points, wrong_points, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 0, now(), now())
       ON CONFLICT (competition_id, difficulty) DO NOTHING`,
      [uuidv7(), competitionId, r.difficulty, r.from, r.to, r.to - r.from + 1, r.points],
    );
  }

  // Syarat jalur Gratis. Diganti ke daftar terbaru selama belum ada peserta yang mengirim bukti.
  const { rows: hasSub } = await client.query(
    `SELECT 1 FROM registration_requirement_submissions s JOIN free_requirements f ON f.id = s.free_requirement_id
     WHERE f.competition_id = $1 LIMIT 1`,
    [competitionId],
  );
  if (!hasSub.length) {
    await client.query(`DELETE FROM free_requirements WHERE competition_id = $1`, [competitionId]);
    // Tautan resmi (twibbon/IG) masih contoh — ganti dengan tautan dari panitia (dapat diubah di admin).
    const reqs = [
      // Judul & urutan harus sama dengan FREE_EVIDENCE_RULES (registrations/policies.ts).
      ["Follow Instagram", "Ikuti akun Instagram resmi @aksarachampion, lalu unggah tangkapan layar yang menunjukkan akun sudah diikuti.", 1, "https://instagram.com/aksarachampion", "Buka Instagram"],
      ["Upload Twibbon", "Pasang twibbon resmi Aksara Champion di Instagram, lalu unggah tangkapan layar postingannya.", 1, "/twibbon", "Buat twibbon"],
      ["Komen dan ajak minimal tag 5 teman di komentar", "Tulis komentar pada postingan resmi dan tag minimal 5 teman. Unggah tangkapan layar komentar yang terlihat.", 1, "https://instagram.com/aksarachampion", "Buka postingan"],
      ["Share poster ke Instagram Story", "Bagikan poster resmi ke Instagram Story, lalu unggah tangkapan layar story yang sudah tayang.", 1, null, null],
      ["Share poster ke 3 grup", "Bagikan poster/informasi lomba ke 3 grup WhatsApp, Telegram, atau lainnya. Unggah satu tangkapan layar untuk setiap grup.", 3, null, null],
    ];
    for (const [i, [title, description, minFiles, actionUrl, actionLabel]] of reqs.entries()) {
      await client.query(
        `INSERT INTO free_requirements (id, competition_id, title, description, input_type, min_files, action_url, action_label, is_required, sort_order, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 'FILE_UPLOAD', $5, $6, $7, true, $8, true, now(), now())`,
        [uuidv7(), competitionId, title, description, minFiles, actionUrl, actionLabel, i + 1],
      );
    }
  }

  const { rows: hasTpl } = await client.query(`SELECT 1 FROM certificate_templates WHERE competition_id = $1 LIMIT 1`, [competitionId]);
  if (!hasTpl.length) {
    for (const [type, name] of [["PARTICIPATION", "Sertifikat Partisipasi"], ["WINNER", "Sertifikat Juara"]]) {
      await client.query(
        `INSERT INTO certificate_templates (id, competition_id, type, name, background_file_key, layout, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, true, now(), now())`,
        [uuidv7(), competitionId, type, name, `templates/${type.toLowerCase()}.png`, JSON.stringify({ name: { x: 0.5, y: 0.45 }, qr: { x: 0.85, y: 0.8 } })],
      );
    }
  }

  await client.query("COMMIT");
  const count = Object.keys(subjectId).length;
  console.log(`Data master siap: ${LEVELS.length} jenjang, ${count} mapel, event "Aksara Champion 2026" (${count} jadwal), 4 aturan skor.`);
} catch (err) {
  await client.query("ROLLBACK");
  throw err;
} finally {
  await client.end();
}
