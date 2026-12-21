import { describe, expect, it } from "vitest";
import {
  type MetricDefinition,
  defineMetrics,
  formatCompactMoney,
  formatExactMoney,
  formatMetricValue,
  metricChange,
} from "./metrics.js";

const pounds = (value: number) => Math.round(value * 100);

describe("formatCompactMoney", () => {
  it.each([
    [0, "£0"],
    [pounds(86), "£86"],
    [pounds(1234), "£1,234"],
    [pounds(9999), "£9,999"],
    [pounds(9999.4), "£9,999"],
    [pounds(10000), "£10.0k"],
    [pounds(86400), "£86.4k"],
    [pounds(86449), "£86.4k"],
    [pounds(86450), "£86.5k"],
    [pounds(99900), "£99.9k"],
    [pounds(100000), "£100k"],
    [pounds(412380), "£412k"],
    [pounds(999400), "£999k"],
    [pounds(999600), "£1.00m"],
    [pounds(1000000), "£1.00m"],
    [pounds(4860000), "£4.86m"],
    [pounds(4864999), "£4.86m"],
    [pounds(12340000), "£12.3m"],
    [pounds(123400000), "£123m"],
    [pounds(9996000), "£10.0m"],
    [pounds(999600000), "£1.00bn"],
    [pounds(1234000000), "£1.23bn"],
  ])("writes %i pence as %s", (pence, text) => {
    expect(formatCompactMoney(pence)).toBe(text);
  });

  it("keeps three significant figures, never more or fewer, above £10,000", () => {
    for (const value of [10000, 12345, 54321, 99999, 123456, 987654, 1234567, 9876543, 98765432]) {
      const digits = formatCompactMoney(pounds(value)).replace(/[^0-9]/g, "");
      expect(digits).toHaveLength(3);
    }
  });

  it("never shows pence, in full or compact", () => {
    expect(formatCompactMoney(123456)).toBe("£1,235");
    expect(formatCompactMoney(1)).toBe("£0");
    expect(formatCompactMoney(49)).toBe("£0");
    expect(formatCompactMoney(50)).toBe("£1");
    expect(formatCompactMoney(1234567)).toBe("£12.3k");
    expect(formatCompactMoney(99999999)).toBe("£1.00m");
  });

  it("writes a negative with a true minus sign", () => {
    expect(formatCompactMoney(-pounds(86400))).toBe("\u2212£86.4k");
    expect(formatCompactMoney(-pounds(412))).toBe("\u2212£412");
    expect(formatCompactMoney(-pounds(999600))).toBe("\u2212£1.00m");
  });

  it("does not turn a rounded-to-zero amount into negative zero", () => {
    expect(formatCompactMoney(-10)).toBe("£0");
  });

  it("shows a dash for a value that is not a number", () => {
    expect(formatCompactMoney(Number.NaN)).toBe("—");
    expect(formatCompactMoney(Number.POSITIVE_INFINITY)).toBe("—");
  });
});

describe("formatExactMoney", () => {
  it("writes whole pounds with grouping and no pence", () => {
    expect(formatExactMoney(pounds(2104500))).toBe("£2,104,500");
    expect(formatExactMoney(pounds(412))).toBe("£412");
    expect(formatExactMoney(123456)).toBe("£1,235");
    expect(formatExactMoney(0)).toBe("£0");
  });

  it("writes a negative with a true minus sign", () => {
    expect(formatExactMoney(-pounds(1738200))).toBe("\u2212£1,738,200");
  });

  it("shows a dash for a value that is not a number", () => {
    expect(formatExactMoney(Number.NaN)).toBe("—");
  });
});

const hammer: MetricDefinition = {
  id: "hammer_total",
  label: "Hammer total",
  kind: "flow",
  unit: "pence",
  changeUnit: "percent",
  riseIsGood: true,
  capability: "finance.read",
};

describe("formatMetricValue", () => {
  it("gives the compact and the exact form of money", () => {
    expect(formatMetricValue(hammer, pounds(412380))).toEqual({
      text: "£412k",
      exact: "£412,380",
    });
  });

  it("writes rates, days and counts in their own unit", () => {
    expect(formatMetricValue({ unit: "rate" }, 6244)).toEqual({
      text: "62.4%",
      exact: "62.4%",
    });
    expect(formatMetricValue({ unit: "days" }, 10)).toEqual({ text: "1 day", exact: "1 day" });
    expect(formatMetricValue({ unit: "days" }, 25)).toEqual({
      text: "2.5 days",
      exact: "2.5 days",
    });
    expect(formatMetricValue({ unit: "count" }, 12345)).toEqual({
      text: "12,345",
      exact: "12,345",
    });
  });

  it("writes a ratio from hundredths with two decimals", () => {
    expect(formatMetricValue({ unit: "ratio" }, 312)).toEqual({ text: "3.12", exact: "3.12" });
    expect(formatMetricValue({ unit: "ratio" }, 50)).toEqual({ text: "0.50", exact: "0.50" });
    expect(formatMetricValue({ unit: "ratio" }, 120000).text).toBe("1,200.00");
  });

  it("shows a dash, never zero, when there is no value", () => {
    expect(formatMetricValue(hammer, null)).toEqual({ text: "—", exact: "No data" });
    expect(formatMetricValue({ unit: "count" }, Number.NaN).text).toBe("—");
  });
});

describe("metricChange", () => {
  const rate = { changeUnit: "points", riseIsGood: true } as const;
  const owed = { changeUnit: "pence", riseIsGood: false } as const;
  const count = { changeUnit: "count", riseIsGood: false } as const;
  const days = { changeUnit: "days", riseIsGood: false } as const;
  const percent = { changeUnit: "percent", riseIsGood: true } as const;

  it("writes a ratio's change in two decimals", () => {
    const ratio = { changeUnit: "ratio", riseIsGood: true } as const;
    expect(metricChange(ratio, 312, 287)).toMatchObject({
      value: 0.25,
      unit: "ratio",
      direction: "up",
      tone: "good",
      text: "0.25",
      spoken: "Up 0.25, better",
    });
    expect(metricChange(ratio, 287, 312)).toMatchObject({ direction: "down", tone: "bad" });
    expect(metricChange(ratio, 312, 312)).toMatchObject({ direction: "flat", text: "0.00" });
  });

  it("writes a percentage change against the period before", () => {
    const change = metricChange(percent, 2104500, 1738200);
    expect(change).toMatchObject({
      value: 21,
      unit: "percent",
      direction: "up",
      tone: "good",
      text: "21%",
      spoken: "Up 21%, better",
    });
  });

  it("keeps one decimal under 10% so a small move is not shown as zero", () => {
    expect(metricChange(percent, 1004, 1000)).toMatchObject({ value: 0.4, text: "0.4%" });
    expect(metricChange(percent, 1094, 1000)).toMatchObject({ value: 9.4, text: "9.4%" });
    expect(metricChange(percent, 1096, 1000)).toMatchObject({ value: 9.6, text: "9.6%" });
    expect(metricChange(percent, 1105, 1000)).toMatchObject({ value: 11, text: "11%" });
  });

  it("writes a percentage drop as down and worse when a rise is good", () => {
    expect(metricChange(percent, 800, 1000)).toMatchObject({
      value: -20,
      direction: "down",
      tone: "bad",
      spoken: "Down 20%, worse",
    });
  });

  it("measures percent against the size of a negative base", () => {
    expect(metricChange(percent, -50, -100)?.value).toBe(50);
    expect(metricChange(percent, -150, -100)?.value).toBe(-50);
  });

  it("has no percentage change from zero", () => {
    expect(metricChange(percent, 500, 0)).toBeNull();
    expect(metricChange(percent, 0, 0)).toBeNull();
  });

  it("writes a rate's change in points", () => {
    expect(metricChange(rate, 6240, 5810)).toMatchObject({
      value: 4.3,
      unit: "points",
      direction: "up",
      tone: "good",
      text: "4.3 pts",
      spoken: "Up 4.3 pts, better",
    });
    expect(metricChange(rate, 5810, 6240)).toMatchObject({
      value: -4.3,
      direction: "down",
      tone: "bad",
    });
  });

  it("calls a rise bad and a fall good when a rise is bad", () => {
    expect(metricChange(owed, pounds(86400), pounds(40000))).toMatchObject({
      unit: "pence",
      direction: "up",
      tone: "bad",
      text: "£46.4k",
      exact: "£46,400",
      spoken: "Up £46,400, worse",
    });
    expect(metricChange(owed, pounds(40000), pounds(86400))).toMatchObject({
      direction: "down",
      tone: "good",
      spoken: "Down £46,400, better",
    });
  });

  it("writes counts and days in their own unit", () => {
    expect(metricChange(count, 12, 9)).toMatchObject({
      value: 3,
      unit: "count",
      text: "3",
      tone: "bad",
    });
    expect(metricChange(count, 1250, 0)).toMatchObject({ text: "1,250" });
    expect(metricChange(days, 25, 40)).toMatchObject({
      value: -1.5,
      unit: "days",
      text: "1.5 days",
      direction: "down",
      tone: "good",
    });
    expect(metricChange(days, 30, 20)).toMatchObject({ text: "1 day" });
  });

  it("is flat and neutral when nothing moved, or the move would read as zero", () => {
    for (const change of [
      metricChange(percent, 1000, 1000),
      metricChange(percent, 1000.01, 1000),
      metricChange(rate, 6241, 6240),
      metricChange(count, 5, 5),
      metricChange(owed, 10040, 10000),
    ]) {
      expect(change).toMatchObject({ value: 0, direction: "flat", tone: "neutral" });
      expect(change?.spoken).toBe("No change");
    }
  });

  it("is neutral, never good or bad, for a flat change whichever way a rise points", () => {
    expect(metricChange({ changeUnit: "count", riseIsGood: true }, 4, 4)?.tone).toBe("neutral");
    expect(metricChange({ changeUnit: "count", riseIsGood: false }, 4, 4)?.tone).toBe("neutral");
  });

  it("has no change when either figure is missing", () => {
    expect(metricChange(percent, null, 10)).toBeNull();
    expect(metricChange(percent, 10, null)).toBeNull();
    expect(metricChange(percent, undefined, 10)).toBeNull();
    expect(metricChange(percent, Number.NaN, 10)).toBeNull();
    expect(metricChange(rate, 10, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("is deterministic for the same inputs", () => {
    expect(metricChange(rate, 6240, 5810)).toEqual(metricChange(rate, 6240, 5810));
  });
});

describe("defineMetrics", () => {
  it("returns the registry unchanged", () => {
    const registry = defineMetrics({ hammer_total: hammer });
    expect(registry.hammer_total).toBe(hammer);
  });

  it("rejects an entry whose id differs from its key", () => {
    expect(() => defineMetrics({ other: hammer })).toThrow(/must have the id "other"/);
  });
});
