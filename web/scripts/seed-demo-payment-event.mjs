// Event DEMO "Aksara Champion - DEMO PAYMENT TEST" untuk menguji alur pendaftaran & pembayaran.
// Hanya untuk database LOKAL (localhost / 127.0.0.1). Tidak menyentuh event lain.
// Pemakaian:
//   node scripts/seed-demo-payment-event.mjs            # buat / perbarui & aktifkan
//   node scripts/seed-demo-payment-event.mjs --disable  # nonaktifkan (kembali ke DRAFT)
//   node scripts/seed-demo-payment-event.mjs --delete   # hapus bila belum ada pendaftar
import pg from "pg";

for (const envFile of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(envFile);
  } catch {
    // File opsional.
  }
}

const SLUG = "demo-payment-test";
const NAME = "Aksara Champion - DEMO PAYMENT TEST";
const DESCRIPTION = "DEMO / KHUSUS PENGUJIAN. Event simulasi untuk menguji alur pendaftaran dan pembayaran.";
const SUBJECT = { levelCode: "SMA", name: "Matematika" };

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) return fail("DATABASE_URL belum diatur.");
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1"].includes(host)) {
    return fail(`Dibatalkan: host database "${host}" bukan lokal. Event DEMO hanya untuk database lokal.`);
  }

  const mode = process.argv.includes("--disable") ? "disable" : process.argv.includes("--delete") ? "delete" : "enable";
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const existing = await client.query("select id from competitions where slug = $1", [SLUG]);

    if (mode === "disable") {
      if (!existing.rowCount) return console.log("Event DEMO belum ada; tidak ada yang dinonaktifkan.");
      await client.query("update competitions set status = 'DRAFT', updated_at = now() where slug = $1", [SLUG]);
      return console.log("Event DEMO dinonaktifkan (status DRAFT). Peserta tidak dapat melihatnya lagi.");
    }

    if (mode === "delete") {
      if (!existing.rowCount) return console.log("Event DEMO belum ada.");
      const id = existing.rows[0].id;
      const regs = await client.query("select count(*)::int n from registrations where competition_id = $1", [id]);
      if (regs.rows[0].n > 0) return fail(`Event DEMO punya ${regs.rows[0].n} pendaftaran. Tidak dihapus; gunakan --disable.`);
      await client.query("begin");
      await client.query("delete from competition_subjects where competition_id = $1", [id]);
      await client.query("delete from competitions where id = $1", [id]);
      await client.query("commit");
      return console.log("Event DEMO dihapus. Data event lain tidak tersentuh.");
    }

    // enable: mapel master harus sudah ada (dibuat oleh migration master mapel).
    const subject = await client.query(
      `select s.id from subjects s join education_levels el on el.id = s.education_level_id
       where el.code = $1 and s.name = $2 and s.is_active = true`,
      [SUBJECT.levelCode, SUBJECT.name],
    );
    if (!subject.rowCount) return fail('Mapel master SMA "Matematika" tidak ditemukan. Jalankan migration master mapel terlebih dahulu.');

    await client.query("begin");
    const comp = await client.query(
      `insert into competitions (id, slug, name, description, status, registration_open_at, registration_close_at,
          event_start_at, event_end_at, vip_price, vip_included_subjects, vip_extra_subject_price,
          max_subjects_free, max_subjects_vip, kisi_quota, kisi_vip_count, kisi_free_count,
          free_registration_enabled, vip_registration_enabled, payment_expiry_minutes, created_at, updated_at)
       values (gen_random_uuid(), $1, $2, $3, 'PUBLISHED', now() - interval '1 day', now() + interval '30 days',
          now() + interval '1 day', now() + interval '30 days', 10000, 5, 10000,
          5, 10, 100, 0, 0, false, true, 60, now(), now())
       on conflict (slug) do update set name = excluded.name, description = excluded.description, status = 'PUBLISHED',
          registration_open_at = excluded.registration_open_at, registration_close_at = excluded.registration_close_at,
          event_start_at = excluded.event_start_at, event_end_at = excluded.event_end_at, vip_price = excluded.vip_price,
          vip_included_subjects = excluded.vip_included_subjects, vip_extra_subject_price = excluded.vip_extra_subject_price,
          free_registration_enabled = false, vip_registration_enabled = true, kisi_quota = excluded.kisi_quota, updated_at = now()
       returning id`,
      [SLUG, NAME, DESCRIPTION],
    );
    const competitionId = comp.rows[0].id;
    await client.query(
      `insert into competition_subjects (id, competition_id, subject_id, window_start_at, start_close_at, window_end_at,
          duration_minutes, question_count, status, created_at, updated_at)
       values (gen_random_uuid(), $1, $2, now() + interval '1 day', now() + interval '1 day 2 hours', now() + interval '1 day 4 hours',
          120, 30, 'SCHEDULED', now(), now())
       on conflict (competition_id, subject_id) do update set status = 'SCHEDULED', updated_at = now()`,
      [competitionId, subject.rows[0].id],
    );
    await client.query("commit");

    const check = await client.query(
      `select c.name, c.status, c.vip_price, (select count(*)::int from competition_subjects cs where cs.competition_id = c.id) subjects
       from competitions c where c.id = $1`,
      [competitionId],
    );
    console.log("Event DEMO siap:", check.rows[0]);
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

await main();
