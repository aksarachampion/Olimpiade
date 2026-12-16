import test from "node:test";
import assert from "node:assert/strict";
import { planExtension, planReset, reminderTemplateCode, tomorrowWibRange } from "../src/server/modules/exams/session-policy.ts";

const at = (iso) => new Date(iso);

test("besok WIB: 23:30 WIB masih menghitung tanggal WIB, bukan UTC", () => {
  // 2026-12-15 23:30 WIB = 16:30 UTC → besok = 16 Des WIB.
  const r = tomorrowWibRange(at("2026-12-15T16:30:00Z"));
  assert.equal(r.date, "2026-12-16");
  assert.equal(r.start.toISOString(), "2026-12-15T17:00:00.000Z");
  assert.equal(r.end.toISOString(), "2026-12-16T17:00:00.000Z");
  // 2026-12-16 00:30 WIB = 15 Des 17:30 UTC → besok = 17 Des.
  assert.equal(tomorrowWibRange(at("2026-12-15T17:30:00Z")).date, "2026-12-17");
});

test("kode template pengingat unik per jadwal mapel", () => {
  assert.equal(reminderTemplateCode("abc"), "EXAM_REMINDER_H1:abc");
});

const session = { status: "IN_PROGRESS", deadlineAt: at("2026-12-20T03:00:00Z"), extendedMinutes: 0 };
const windowEnd = at("2026-12-20T03:00:00Z");
const now = at("2026-12-20T02:00:00Z");

test("perpanjangan: valid menggeser deadline", () => {
  const p = planExtension(session, windowEnd, 15, now, 30);
  assert.equal(p.ok, true);
  assert.equal(p.value.toISOString(), "2026-12-20T03:15:00.000Z");
});

test("perpanjangan: batas per aksi, total, akhir jendela, dan waktu habis", () => {
  assert.equal(planExtension(session, windowEnd, 0, now, 30).ok, false);
  assert.equal(planExtension(session, windowEnd, 61, now, 30).ok, false);
  assert.equal(planExtension(session, windowEnd, 1.5, now, 30).ok, false);
  assert.equal(planExtension({ ...session, extendedMinutes: 50 }, windowEnd, 15, now, 30).ok, false);
  // Deadline sudah 30 menit lewat akhir jendela → maksimal +30 lagi.
  const late = { ...session, deadlineAt: at("2026-12-20T03:30:00Z") };
  assert.equal(planExtension(late, windowEnd, 31, now, 30).ok, false);
  assert.equal(planExtension(late, windowEnd, 30, now, 30).ok, true);
  // Sudah lewat deadline + grace.
  assert.equal(planExtension(session, windowEnd, 10, at("2026-12-20T03:01:00Z"), 30).ok, false);
  assert.equal(planExtension({ ...session, status: "SUBMITTED" }, windowEnd, 10, now, 30).ok, false);
});

const cs = {
  status: "ONGOING",
  startCloseAt: at("2026-12-20T01:30:00Z"),
  windowEndAt: at("2026-12-20T03:00:00Z"),
  durationMinutes: 120,
  packageStatus: "LOCKED",
};
const none = { rankingResults: 0, certificates: 0 };

test("reset: deadline baru dibatasi akhir jendela", () => {
  const p = planReset({ status: "SUBMITTED" }, cs, none, at("2026-12-20T01:15:00Z"));
  assert.equal(p.ok, true);
  assert.equal(p.value.deadlineAt.toISOString(), "2026-12-20T03:00:00.000Z");
  const early = planReset({ status: "IN_PROGRESS" }, cs, none, at("2026-12-20T00:30:00Z"));
  assert.equal(early.value.deadlineAt.toISOString(), "2026-12-20T02:30:00.000Z");
});

test("reset: ditolak bila sudah ranking/sertifikat/void/lewat batas mulai", () => {
  const t = at("2026-12-20T01:00:00Z");
  assert.equal(planReset({ status: "SCORED" }, cs, { rankingResults: 1, certificates: 0 }, t).ok, false);
  assert.equal(planReset({ status: "SCORED" }, { ...cs, status: "RANKED" }, none, t).ok, false);
  assert.equal(planReset({ status: "SCORED" }, cs, { rankingResults: 0, certificates: 1 }, t).ok, false);
  assert.equal(planReset({ status: "VOID" }, cs, none, t).ok, false);
  assert.equal(planReset({ status: "IN_PROGRESS" }, { ...cs, packageStatus: "VALIDATED" }, none, t).ok, false);
  assert.equal(planReset({ status: "IN_PROGRESS" }, cs, none, at("2026-12-20T01:31:00Z")).ok, false);
});
