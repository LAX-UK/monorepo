import { formatMajorMoney } from "@auction/ui/lib/money-format";
import { describe, expect, it } from "vitest";
import {
  dash,
  formatCount,
  formatDate,
  formatDateInline,
  formatDateShort,
  formatDateTime,
  formatDateTimeShort,
  formatEventTime,
  formatKpiMoney,
  formatMoney,
  formatPercent,
  formatPeriod,
} from "./format";

describe("format", () => {
  it("formats money in GBP by default", () => {
    expect(formatMoney(1234.5)).toMatch(/£1,234\.50/);
  });

  it("formats money with currency", () => {
    expect(formatMoney(100, "USD")).toMatch(/\$100/);
  });

  it("formats dates", () => {
    const s = formatDate(new Date("2026-05-19T12:00:00Z"));
    expect(s).toContain("2026");
  });

  it("formats short dates with 2-digit year", () => {
    const s = formatDateShort(new Date("2026-05-19T12:00:00Z"));
    expect(s).toMatch(/19 May 26/);
    expect(s).not.toContain("2026");
  });

  it("formats short date time with 2-digit year when reference year differs", () => {
    const s = formatDateTimeShort(
      new Date("2025-05-19T14:30:00Z"),
      new Date("2026-05-18T12:00:00Z"),
    );
    expect(s).toMatch(/19 May 25/);
    expect(s).not.toContain("2025");
  });

  it("formats date time", () => {
    const s = formatDateTime(new Date("2026-05-19T14:30:00Z"));
    expect(s).not.toBe("—");
  });

  it("formats percent", () => {
    expect(formatPercent(12.5)).toContain("%");
  });

  it("formats count", () => {
    expect(formatCount(1200)).toBeTruthy();
  });

  it("dash returns em dash for empty values", () => {
    expect(dash(null)).toBe("—");
    expect(dash(undefined)).toBe("—");
    expect(dash("")).toBe("—");
    expect(dash("  ")).toBe("  ");
    expect(dash("ok")).toBe("ok");
  });
});

describe("formatDateInline", () => {
  it("never lets a line break inside a date", () => {
    const date = new Date("2026-11-04T12:00:00Z");
    expect(formatDateInline(date)).toBe("4\u00a0Nov\u00a02026");
    expect(formatDateInline(date).replace(/\u00a0/g, " ")).toBe(formatDate(date));
    expect(formatDateInline(null)).toBe(formatDate(null));
  });
});

describe("formatKpiMoney", () => {
  it("shows whole pounds below 100k, compact above, and zero as £0", () => {
    expect(formatKpiMoney(0)).toBe("£0");
    expect(formatKpiMoney("83750.00")).toBe("£83,750");
    expect(formatKpiMoney(1_234_567)).toBe("£1.2m");
    expect(formatKpiMoney(null)).toBe("—");
    expect(formatKpiMoney("abc")).toBe("—");
  });
});

describe("formatPeriod", () => {
  it("joins two dates with an arrow", () => {
    expect(formatPeriod("2026-01-01T00:00:00Z", "2026-06-22T00:00:00Z")).toBe(
      "1 Jan 2026 → 22 Jun 2026",
    );
  });

  it("reads an epoch or missing start as an open-ended period", () => {
    expect(formatPeriod(new Date(0), "2026-06-22T00:00:00Z")).toBe("Up to 22 Jun 2026");
    expect(formatPeriod("1970-01-01T00:00:00.000Z", "2026-06-22T00:00:00Z")).toBe(
      "Up to 22 Jun 2026",
    );
    expect(formatPeriod(null, "2026-06-22T00:00:00Z")).toBe("Up to 22 Jun 2026");
    expect(formatPeriod(null, null)).toBe("—");
  });
});

describe("formatEventTime", () => {
  const now = new Date("2026-11-10T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);

  it("reads the last day as relative time", () => {
    expect(formatEventTime(ago(20_000), now)).toBe("just now");
    expect(formatEventTime(ago(5 * 60_000), now)).toBe("5 minutes ago");
    expect(formatEventTime(ago(3 * 3_600_000 + 20 * 60_000), now)).toBe("3 hours ago");
    expect(formatEventTime(ago(23 * 3_600_000 + 59 * 60_000), now)).toBe("23 hours ago");
  });

  it("reads anything older as the date", () => {
    expect(formatEventTime(ago(24 * 3_600_000), now)).toBe(formatDateInline(ago(24 * 3_600_000)));
    expect(formatEventTime("2026-10-29T08:00:00Z", now)).toBe("29\u00a0Oct\u00a02026");
  });

  it("never shows a time ahead of now as the future", () => {
    expect(formatEventTime(new Date(now.getTime() + 60_000), now)).toBe("just now");
  });

  it("is a dash with no date", () => {
    expect(formatEventTime(null, now)).toBe("—");
  });
});

// format.ts keeps its own small money formatter to stay out of the shared chunk; this pins it to
// the shared one so the two cannot drift.
describe("formatMoney matches the shared family formatter", () => {
  const amounts = [-1234.5, -19.999, -0.004, -0, 0, 0.005, 19.999, 1e9];
  for (const currency of ["GBP", "EUR", "USD", "JPY"]) {
    it(`gives the same text for ${currency}`, () => {
      for (const amount of amounts) {
        expect(formatMoney(amount, currency)).toBe(formatMajorMoney(amount, { currency }));
      }
    });
  }
});
