// Data DEMO ujian serentak untuk pengujian LOKAL saja (localhost / 127.0.0.1).
// Membuat: event "demo-exam-test", 1 mapel (Matematika PT) dengan paket 30 soal terkunci,
// 3 akun peserta demo (demo.ujian1..3@local.test), dan pendaftaran aktif masing-masing.
// Idempotent: menjalankan ulang tidak menggandakan data. Tidak menghapus data lain.
//   node scripts/seed-demo-exam.mjs [--start-in=2]   # menit sampai ujian dibuka (default 2)
import { randomBytes, randomUUID, scrypt } from "node:crypto";
import { promisify } from "node:util";
import pg from "pg";

for (const envFile of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(envFile);
  } catch {
    // opsional
  }
}

const SLUG = "demo-exam-test";
const EVENT_NAME = "Aksara Champion - DEMO UJIAN (uji serentak)";
const EVENT_DESC = "DEMO / KHUSUS PENGUJIAN. Data dummy lokal untuk menguji ruang ujian, hitung mundur, autosave, dan submit.";
const DEMO_PASSWORD = "DemoUjian!2026"; // hanya akun demo lokal, bukan kredensial production
const DEMO_USERS = [
  { email: "demo.ujian1@local.test", name: "Demo Ujian 1" },
  { email: "demo.ujian2@local.test", name: "Demo Ujian 2" },
  { email: "demo.ujian3@local.test", name: "Demo Ujian 3" },
];
const QUESTION_COUNT = 30;
const startInMinutes = Number((process.argv.find((a) => a.startsWith("--start-in=")) ?? "--start-in=2").split("=")[1]);

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum diatur.");
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1"].includes(host)) throw new Error(`Dibatalkan: host "${host}" bukan lokal. Data demo hanya untuk database lokal.`);

async function hashPassword(plain) {
  const salt = randomBytes(16);
  const hash = await promisify(scrypt)(plain, salt, 64);
  return "scrypt$" + salt.toString("base64") + "$" + hash.toString("base64");
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("begin");

  const level = (await client.query("select id from education_levels where code = 'UNIVERSITAS'")).rows[0];
  const subject = (await client.query(
    "select s.id from subjects s where s.education_level_id = $1 and s.name = 'Matematika' and s.is_active = true",
    [level.id],
  )).rows[0];
  if (!level || !subject) throw new Error("Mapel master Perguruan Tinggi \"Matematika\" belum ada. Jalankan migration master mapel dulu.");

  // Event demo (slug unik; tidak mengubah event lain).
  const comp = await client.query(
    `insert into competitions (id, slug, name, description, status, registration_open_at, registration_close_at,
        event_start_at, event_end_at, vip_price, vip_included_subjects, vip_extra_subject_price, max_subjects_free, max_subjects_vip,
        kisi_quota, kisi_vip_count, kisi_free_count, free_registration_enabled, vip_registration_enabled, payment_expiry_minutes, created_at, updated_at)
     values (gen_random_uuid(), $1, $2, $3, 'PUBLISHED', now() - interval '1 day', now() + interval '30 days',
        now() - interval '1 day', now() + interval '30 days', 10000, 5, 10000, 5, 10, 0, 0, 0, false, true, 60, now(), now())
     on conflict (slug) do update set name = excluded.name, description = excluded.description, status = 'PUBLISHED', updated_at = now()
     returning id`,
    [SLUG, EVENT_NAME, EVENT_DESC],
  );
  const competitionId = comp.rows[0].id;

  // Jadwal mapel: dibuka dalam N menit (default 2), ditutup mulai 60 menit setelahnya, berakhir 3 jam dari buka.
  const cs = await client.query(
    `insert into competition_subjects (id, competition_id, subject_id, window_start_at, start_close_at, window_end_at,
        duration_minutes, question_count, status, package_status, created_at, updated_at)
     values (gen_random_uuid(), $1, $2, now() + make_interval(mins => $3), now() + make_interval(mins => $3 + 60),
        now() + make_interval(mins => $3 + 180), 120, $4, 'SCHEDULED', 'LOCKED', now(), now())
     on conflict (competition_id, subject_id) do update set window_start_at = excluded.window_start_at,
        start_close_at = excluded.start_close_at, window_end_at = excluded.window_end_at, package_status = 'LOCKED', updated_at = now()
     returning id`,
    [competitionId, subject.id, startInMinutes, QUESTION_COUNT],
  );
  const csId = cs.rows[0].id;

  // Paket soal: dibuat sekali (idempotent berdasarkan jumlah paket).
  const existingPkg = await client.query("select count(*)::int n from competition_subject_questions where competition_subject_id = $1", [csId]);
  if (existingPkg.rows[0].n < QUESTION_COUNT) {
    await client.query("delete from competition_subject_questions where competition_subject_id = $1", [csId]);
    const difficulties = ["EASY", "MEDIUM", "HARD", "VERY_HARD"];
    const points = { EASY: 2, MEDIUM: 3, HARD: 4, VERY_HARD: 5 };
    for (let n = 1; n <= QUESTION_COUNT; n += 1) {
      const diff = n <= 8 ? "EASY" : n <= 16 ? "MEDIUM" : n <= 24 ? "HARD" : "VERY_HARD";
      const q = await client.query(
        `insert into questions (id, subject_id, difficulty, question_type, content, status, version, is_annulled, created_at, updated_at)
         values (gen_random_uuid(), $1, $2, 'SINGLE_CHOICE', $3, 'APPROVED', 1, false, now(), now()) returning id`,
        [subject.id, diff, `[DEMO] Soal ${n}: Berapakah hasil dari ${n} + ${n} ?`],
      );
      const qid = q.rows[0].id;
      const correct = n % 5; // kunci jawaban hanya tersimpan di database
      for (let i = 0; i < 5; i += 1) {
        const label = "ABCDE"[i];
        await client.query(
          `insert into question_options (id, question_id, label, content, is_correct, sort_order)
           values (gen_random_uuid(), $1, $2, $3, $4, $5)`,
          [qid, label, `Pilihan ${label} (${n})`, i === correct, i + 1],
        );
      }
      await client.query(
        `insert into competition_subject_questions (id, competition_subject_id, question_number, question_id, difficulty_snapshot, points_snapshot, created_at)
         values (gen_random_uuid(), $1, $2, $3, $4, $5, now())`,
        [csId, n, qid, diff, points[diff]],
      );
    }
  }

  // Akun peserta demo + pendaftaran aktif.
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const [i, u] of DEMO_USERS.entries()) {
    const user = await client.query(
      `insert into users (id, email, name, password_hash, role, status, created_at, updated_at)
       values (gen_random_uuid(), $1, $2, $3, 'PARTICIPANT', 'ACTIVE', now(), now())
       on conflict (email) do update set name = excluded.name, status = 'ACTIVE', updated_at = now()
       returning id`,
      [u.email, u.name, passwordHash],
    );
    const reg = await client.query(
      `insert into registrations (id, user_id, competition_id, education_level_id, registration_type, status, school_name_snapshot,
          full_name_snapshot, price_amount, submitted_at, activated_at, subjects_locked_at, created_at, updated_at)
       values (gen_random_uuid(), $1, $2, $3, 'VIP', 'ACTIVE', $4, $5, 0, now(), now(), now(), now(), now())
       on conflict (user_id, competition_id) do update set status = 'ACTIVE', updated_at = now()
       returning id`,
      [user.rows[0].id, competitionId, level.id, "SMA Demo " + (i + 1), u.name],
    );
    await client.query(
      `insert into registration_subjects (id, registration_id, competition_subject_id, created_at)
       values (gen_random_uuid(), $1, $2, now())
       on conflict (registration_id, competition_subject_id) do nothing`,
      [reg.rows[0].id, csId],
    );
  }

  await client.query("commit");

  const summary = await client.query(
    `select c.slug, c.status, cs.window_start_at, cs.package_status,
       (select count(*)::int from competition_subject_questions q where q.competition_subject_id = cs.id) as questions,
       (select count(*)::int from registration_subjects rs where rs.competition_subject_id = cs.id) as participants
     from competition_subjects cs join competitions c on c.id = cs.competition_id where cs.id = $1`,
    [csId],
  );
  console.log("Data demo ujian siap:", summary.rows[0]);
  console.log("Akun demo: demo.ujian1..3@local.test (password ada di scripts/seed-demo-exam.mjs, khusus lokal)");
} catch (error) {
  await client.query("rollback").catch(() => {});
  throw error;
} finally {
  await client.end();
}
