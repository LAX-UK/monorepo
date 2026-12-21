import { describe, expect, it } from "vitest";
import { formatDaysAway, formatDue, formatOldest } from "./work-sections-shared";

const NOW = new Date("2026-12-21T14:32:00Z");

describe("work section wording", () => {
  it("says how long the oldest item has waited", () => {
    expect(formatOldest(undefined)).toBeUndefined();
    expect(formatOldest(6 * 24 * 60)).toBe("oldest 6 days");
    expect(formatOldest(24 * 60)).toBe("oldest 1 day");
    expect(formatOldest(3 * 60 + 20)).toBe("oldest 3 hours");
    expect(formatOldest(12)).toBe("oldest 12 minutes");
    expect(formatOldest(0)).toBe("oldest 1 minute");
  });

  it("says when a task is due, in London time", () => {
    expect(formatDue("2026-12-19T10:00:00Z", NOW, true)).toBe("Overdue since Sat");
    // Due earlier today: the time, not today's weekday.
    expect(formatDue("2026-12-21T09:00:00Z", NOW, true)).toBe("Overdue since 09:00");
    expect(formatDue("2026-12-21T17:00:00Z", NOW, false)).toBe("Due today, 17:00");
    expect(formatDue("2026-12-22T09:00:00Z", NOW, false)).toBe("Due tomorrow");
    expect(formatDue("2026-12-24T09:00:00Z", NOW, false)).toBe("Due Thu 24 Dec");
    expect(formatDue("2026-12-01T09:00:00Z", NOW, true)).toBe("Overdue since Tue 1 Dec");
    expect(formatDue(null, NOW, false)).toBe("No due date");
  });

  it("counts days to a sale", () => {
    expect(formatDaysAway(0)).toBe("Today");
    expect(formatDaysAway(1)).toBe("Tomorrow");
    expect(formatDaysAway(3)).toBe("In 3 days");
  });
});
