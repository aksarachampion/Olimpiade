import test from "node:test";
import assert from "node:assert/strict";
import { agendaStatusAt, deriveEventAgendas, deriveSubjectAgendas, overlapsRange } from "../src/server/modules/calendar/derive.ts";

const d = (s) => new Date(s);
const now = d("2026-12-20T10:00:00+07:00");

test("status diturunkan dari waktu server", () => {
  assert.equal(agendaStatusAt(d("2026-12-21T08:00:00+07:00"), d("2026-12-21T10:00:00+07:00"), now), "SCHEDULED");
  assert.equal(agendaStatusAt(d("2026-12-20T09:00:00+07:00"), d("2026-12-20T11:00:00+07:00"), now), "IN_PROGRESS");
  assert.equal(agendaStatusAt(d("2026-12-19T09:00:00+07:00"), d("2026-12-19T11:00:00+07:00"), now), "COMPLETED");
  assert.equal(agendaStatusAt(d("2026-12-21T08:00:00+07:00"), d("2026-12-21T10:00:00+07:00"), now, true), "CANCELLED");
});

test("event DRAFT tidak tampil; event aktif menghasilkan agenda pendaftaran, event, dan hasil", () => {
  const events = [
    { id: "e1", name: "Desember", status: "PUBLISHED", registrationOpenAt: d("2026-12-01T00:00:00+07:00"), registrationCloseAt: d("2026-12-15T23:59:00+07:00"), eventStartAt: d("2026-12-27T08:00:00+07:00"), eventEndAt: d("2026-12-29T17:00:00+07:00"), resultAnnounceAt: d("2026-12-30T10:00:00+07:00") },
    { id: "e2", name: "Draf", status: "DRAFT", registrationOpenAt: d("2026-12-01T00:00:00+07:00"), registrationCloseAt: null, eventStartAt: null, eventEndAt: null, resultAnnounceAt: null },
  ];
  const out = deriveEventAgendas(events, now);
  assert.equal(out.length, 4);
  assert.ok(out.every((a) => a.source === "EVENT" && a.readOnly === true && a.eventId === "e1"));
  assert.deepEqual(out.map((a) => a.category), ["REGISTRATION_OPENING", "REGISTRATION_CLOSING", "COMPETITION_EXAM", "RESULT_ANNOUNCEMENT"]);
  assert.equal(out.find((a) => a.category === "COMPETITION_EXAM").status, "SCHEDULED");
});

test("jadwal ujian per mapel dipetakan dengan waktu mulai dan berakhir; mapel yang sudah dinilai selesai", () => {
  const rows = [
    { id: "s1", competitionId: "e1", windowStartAt: d("2026-12-27T08:00:00+07:00"), windowEndAt: d("2026-12-27T10:00:00+07:00"), status: "SCHEDULED", subject: { name: "Matematika" }, competition: { name: "Desember", status: "PUBLISHED" } },
    { id: "s2", competitionId: "e1", windowStartAt: d("2026-12-18T08:00:00+07:00"), windowEndAt: d("2026-12-18T10:00:00+07:00"), status: "SCORED", subject: { name: "Fisika" }, competition: { name: "Desember", status: "PUBLISHED" } },
    { id: "s3", competitionId: "e2", windowStartAt: d("2026-12-27T08:00:00+07:00"), windowEndAt: d("2026-12-27T10:00:00+07:00"), status: "SCHEDULED", subject: { name: "Kimia" }, competition: { name: "Draf", status: "DRAFT" } },
  ];
  const out = deriveSubjectAgendas(rows, now);
  assert.equal(out.length, 2);
  assert.equal(out[0].source, "UJIAN");
  assert.equal(out[0].status, "SCHEDULED");
  assert.equal(out[1].status, "COMPLETED");
  assert.equal(out[0].startAt.toISOString(), "2026-12-27T01:00:00.000Z");
});

test("filter rentang bersifat inklusif", () => {
  const start = d("2026-12-20T00:00:00+07:00"), end = d("2026-12-20T23:59:59+07:00");
  assert.equal(overlapsRange(d("2026-12-20T10:00:00+07:00"), d("2026-12-20T11:00:00+07:00"), start, end), true);
  assert.equal(overlapsRange(d("2026-12-19T10:00:00+07:00"), d("2026-12-19T11:00:00+07:00"), start, end), false);
  assert.equal(overlapsRange(d("2026-12-21T10:00:00+07:00"), d("2026-12-21T11:00:00+07:00"), start, end), false);
});
