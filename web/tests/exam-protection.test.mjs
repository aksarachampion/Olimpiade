import test from "node:test";
import assert from "node:assert/strict";
import { blockedExamShortcut, isExamViolation, warningLevel } from "../src/lib/exam-protection.ts";

test("exam shortcuts block copy, cut, paste, and print with Ctrl or Command", () => {
  assert.equal(blockedExamShortcut("c", true, false), "COPY_ATTEMPT");
  assert.equal(blockedExamShortcut("X", false, true), "CUT_ATTEMPT");
  assert.equal(blockedExamShortcut("v", true, false), "PASTE_ATTEMPT");
  assert.equal(blockedExamShortcut("p", false, true), "PRINT_ATTEMPT");
  assert.equal(blockedExamShortcut("a", true, false), null);
  assert.equal(blockedExamShortcut("c", false, false), null);
});

test("only defined cheating signals increment the violation count", () => {
  for (const type of ["VISIBILITY_HIDDEN", "FULLSCREEN_EXIT", "COPY_ATTEMPT", "CUT_ATTEMPT", "PASTE_ATTEMPT", "CONTEXT_MENU_ATTEMPT", "DRAG_ATTEMPT", "PRINT_ATTEMPT", "PAGE_LEAVE", "MULTI_TAB_DETECTED"]) {
    assert.equal(isExamViolation(type), true, type);
  }
  for (const type of ["VISIBILITY_VISIBLE", "WINDOW_BLUR", "WINDOW_FOCUS", "OFFLINE", "RECONNECT", "RESUME"]) {
    assert.equal(isExamViolation(type), false, type);
  }
});

test("warnings escalate to admin review only at the configured threshold", () => {
  assert.equal(warningLevel(1, 3), "first");
  assert.equal(warningLevel(2, 3), "repeat");
  assert.equal(warningLevel(3, 3), "review");
});
