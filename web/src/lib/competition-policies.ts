const EVENT_REMINDER_MINUTES_BEFORE = 55;
const EVENT_REMINDER_MINUTES_AFTER = 65;

export function isHttpGroupLink(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function eventReminderRange(now: Date) {
  return {
    start: new Date(now.getTime() + EVENT_REMINDER_MINUTES_BEFORE * 60_000),
    end: new Date(now.getTime() + EVENT_REMINDER_MINUTES_AFTER * 60_000),
  };
}
