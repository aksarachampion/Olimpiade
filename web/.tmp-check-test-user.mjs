import pg from "pg";
for (const file of [".env.local", ".env"]) { try { process.loadEnvFile(file); } catch {} }
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000 });
try {
  await client.connect();
  const result = await client.query("select u.role::text, u.status::text, (p.user_id is not null) as has_profile, (p.education_level_id is not null) as has_level, (select count(*)::int from competitions) as event_count from users u left join participant_profiles p on p.user_id=u.id where lower(u.email)=lower($1)", ["peserta@demo.com"]);
  console.log(JSON.stringify({ accountFound: result.rows.length === 1, ...(result.rows[0] ? result.rows[0] : {}) }));
} catch (error) { console.error(JSON.stringify({ code: error.code ?? null, message: error.message })); process.exitCode = 1; }
finally { await client.end().catch(() => {}); }
