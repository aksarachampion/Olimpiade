import test from "node:test";
import assert from "node:assert/strict";
import { eventReminderRange, isHttpGroupLink } from "../src/lib/competition-policies.ts";

test("group links accept absolute HTTP(S) URLs only", () => {
  assert.equal(isHttpGroupLink("https://chat.whatsapp.com/example"), true);
  assert.equal(isHttpGroupLink("http://example.test/group"), true);
  assert.equal(isHttpGroupLink("javascript:alert(1)"), false);
  assert.equal(isHttpGroupLink("mailto:admin@example.test"), false);
  assert.equal(isHttpGroupLink("not a URL"), false);
});

test("event reminder window is 55 to 65 minutes before its start", () => {
  const now = new Date("2026-12-16T00:00:00.000Z");
  const { start, end } = eventReminderRange(now);
  assert.equal(start.toISOString(), "2026-12-16T00:55:00.000Z");
  assert.equal(end.toISOString(), "2026-12-16T01:05:00.000Z");
});
