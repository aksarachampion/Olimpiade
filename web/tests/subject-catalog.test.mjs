import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SUBJECT_CATALOG, isCatalogSubject, subjectDurationMinutes } from "../src/lib/subject-catalog.ts";

// Daftar katalog di kode harus sama persis dengan master mapel pada migration.
const sql = readFileSync(new URL("../prisma/migrations/20261212130000_subject_master_by_level/migration.sql", import.meta.url), "utf8");
const firstValues = sql.match(/VALUES([\s\S]*?)\n\)/)[1];
const migrationRows = [...firstValues.matchAll(/\('(SD|SMP|SMA|UNIVERSITAS)', 'AC-[A-Z]+-[A-Z]+', '([^']+)', (\d+)\)/g)].map((m) => ({ level: m[1], name: m[2] }));

for (const level of ["SD", "SMP", "SMA", "UNIVERSITAS"]) {
  test(`katalog ${level} sama dengan master mapel pada migration`, () => {
    const fromMigration = migrationRows.filter((r) => r.level === level).map((r) => r.name).sort();
    assert.deepEqual([...SUBJECT_CATALOG[level]].sort(), fromMigration);
  });
}

test("Perguruan Tinggi = seluruh mapel SMA/SMK ditambah Penalaran Skolastik", () => {
  assert.deepEqual([...SUBJECT_CATALOG.UNIVERSITAS], [...SUBJECT_CATALOG.SMA, "Penalaran Skolastik"]);
});

test("mapel tidak tertukar antarjenjang", () => {
  assert.equal(isCatalogSubject("SD", "Fisika"), false);
  assert.equal(isCatalogSubject("SMP", "Ekonomi"), false);
  assert.equal(isCatalogSubject("SMA", "IPA"), false);
  assert.equal(isCatalogSubject("SMA", "Penalaran Skolastik"), false);
  assert.equal(isCatalogSubject("UNIVERSITAS", "Penalaran Skolastik"), true);
  assert.equal(isCatalogSubject("SD", "Pendidikan Pancasila"), true);
});

test("jenjang tidak dikenal dan data contoh di luar daftar ditolak", () => {
  assert.equal(isCatalogSubject("KSTR", "Matematika"), false);
  assert.equal(isCatalogSubject("SMA", "Informatika"), false);
  assert.equal(isCatalogSubject("SMA", "Pendidikan Agama"), false);
});

test("durasi: Penalaran Skolastik 90 menit, mapel lain 120 menit", () => {
  assert.equal(subjectDurationMinutes("Penalaran Skolastik"), 90);
  assert.equal(subjectDurationMinutes("Matematika"), 120);
  assert.equal(subjectDurationMinutes("Bahasa Indonesia"), 120);
  assert.equal(subjectDurationMinutes("IPA"), 120);
});
