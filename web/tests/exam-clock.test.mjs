import test from "node:test";
import assert from "node:assert/strict";
import { formatClock, nextClientSeq, remainingSeconds, secondsUntil, serverOffsetMs } from "../src/lib/exam-clock.ts";

test("offset dari jam server mengabaikan jam perangkat yang salah", () => {
  // Jam perangkat 5 menit lebih lambat dari server saat respons diterima.
  const localAtReceive = Date.parse("2026-12-27T07:55:00.000Z");
  const offset = serverOffsetMs("2026-12-27T08:00:00.000Z", localAtReceive);
  assert.equal(offset, 5 * 60_000);
  // Deadline 08:30 (server) dan 30 menit tersisa menurut server.
  assert.equal(remainingSeconds("2026-12-27T08:30:00.000Z", offset, localAtReceive), 30 * 60);
});

test("sisa waktu tetap sesuai deadline server setelah jeda (mis. refresh)", () => {
  const localAtReceive = Date.parse("2026-12-27T08:50:00.000Z");
  const offset = serverOffsetMs("2026-12-27T08:50:00.000Z", localAtReceive);
  const deadline = "2026-12-27T09:00:00.000Z";
  // 5 menit kemudian menurut jam perangkat (sama dengan server karena offset 0).
  assert.equal(remainingSeconds(deadline, offset, localAtReceive + 5 * 60_000), 5 * 60);
  // Melewati deadline: tidak negatif.
  assert.equal(remainingSeconds(deadline, offset, localAtReceive + 15 * 60_000), 0);
});

test("hitung mundur sebelum mulai", () => {
  const offset = 0;
  const start = "2026-12-27T08:00:00.000Z";
  assert.equal(secondsUntil(start, offset, Date.parse("2026-12-27T07:59:30.000Z")), 30);
  assert.equal(secondsUntil(start, offset, Date.parse("2026-12-27T08:00:01.000Z")), 0);
});

test("clientSeq selalu naik walau jam perangkat mundur", () => {
  let seq = 0;
  seq = nextClientSeq(seq, 1_000_000);
  const first = seq;
  seq = nextClientSeq(seq, 900_000); // jam mundur
  assert.ok(seq > first);
  seq = nextClientSeq(seq, 2_000_000);
  assert.equal(seq, 2_000_000);
});

test("format HH:mm:ss", () => {
  assert.equal(formatClock(3661), "01:01:01");
  assert.equal(formatClock(-5), "00:00:00");
});
