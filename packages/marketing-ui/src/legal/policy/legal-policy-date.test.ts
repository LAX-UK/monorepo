import { formatDate } from "@auction/datetime";
import { describe, expect, it } from "vitest";
import { formatLegalDate } from "../legal-date.js";
import { formatLegalPolicyDate } from "./legal-policy-page.js";

describe("formatLegalDate", () => {
  it("writes the house date style from @auction/datetime, with 'Sep' and never 'Sept'", () => {
    expect(formatLegalDate("2026-09-12")).toBe("12 Sep 2026");
    expect(formatLegalDate("2026-11-09")).toBe("9 Nov 2026");
    for (let month = 1; month <= 12; month += 1) {
      const iso = `2026-${String(month).padStart(2, "0")}-05`;
      expect(formatLegalDate(iso)).toBe(formatDate(new Date(`${iso}T12:00:00Z`), "Europe/London"));
    }
  });

  it("shows the calendar day it is given, whatever the zone", () => {
    expect(formatLegalDate("2026-01-01")).toBe("1 Jan 2026");
    expect(formatLegalDate("2026-12-31")).toBe("31 Dec 2026");
  });

  it("refuses anything but an ISO calendar date", () => {
    expect(() => formatLegalDate("12 August 2026")).toThrow(RangeError);
    expect(() => formatLegalDate("2026-08-12T10:00:00Z")).toThrow(RangeError);
  });

  it("is the date the policy pages and the legal index show", () => {
    expect(formatLegalPolicyDate("2026-08-12")).toBe(formatLegalDate("2026-08-12"));
  });
});
