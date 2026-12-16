export const EXAM_EVENT_TYPES = [
  "VISIBILITY_HIDDEN",
  "VISIBILITY_VISIBLE",
  "WINDOW_BLUR",
  "WINDOW_FOCUS",
  "FULLSCREEN_EXIT",
  "RECONNECT",
  "OFFLINE",
  "RESUME",
  "MULTI_TAB_DETECTED",
  "COPY_ATTEMPT",
  "CUT_ATTEMPT",
  "PASTE_ATTEMPT",
  "CONTEXT_MENU_ATTEMPT",
  "DRAG_ATTEMPT",
  "PRINT_ATTEMPT",
  "PAGE_LEAVE",
] as const;

export type ExamEventName = (typeof EXAM_EVENT_TYPES)[number];

const VIOLATION_TYPES = new Set<ExamEventName>([
  "VISIBILITY_HIDDEN",
  "FULLSCREEN_EXIT",
  "MULTI_TAB_DETECTED",
  "COPY_ATTEMPT",
  "CUT_ATTEMPT",
  "PASTE_ATTEMPT",
  "CONTEXT_MENU_ATTEMPT",
  "DRAG_ATTEMPT",
  "PRINT_ATTEMPT",
  "PAGE_LEAVE",
]);

export function isExamViolation(type: ExamEventName) {
  return VIOLATION_TYPES.has(type);
}

export function blockedExamShortcut(key: string, ctrlKey: boolean, metaKey: boolean): ExamEventName | null {
  if (!ctrlKey && !metaKey) return null;
  switch (key.toLowerCase()) {
    case "c":
      return "COPY_ATTEMPT";
    case "x":
      return "CUT_ATTEMPT";
    case "v":
      return "PASTE_ATTEMPT";
    case "p":
      return "PRINT_ATTEMPT";
    default:
      return null;
  }
}

export function warningLevel(violationCount: number, threshold: number): "first" | "repeat" | "review" {
  if (violationCount >= threshold) return "review";
  return violationCount <= 1 ? "first" : "repeat";
}
