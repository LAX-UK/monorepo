import { describe, expect, it } from "vitest";
import {
  formatStaffDate,
  formatStaffDateTime,
  formatStaffDateWithYear,
  formatStaffMoney,
  formatStaffMoneyRange,
  formatStaffNumber,
  formatStaffRelative,
  formatStaffRoles,
  formatStaffTime,
  formatStaffTimeOrDateTime,
  formatStaffWholeMoney,
  londonZoneLabel,
  staffShortDateFormat,
} from "./format.js";

const NOW = "2026-11-04T12:00:00Z";

describe("staff date and time formatters", () => {
  it("always shows the year for a permanent record's date, in London time", () => {
    expect(formatStaffDateWithYear("2026-11-20T09:00:00Z")).toBe("Fri 20 Nov 2026");
    expect(formatStaffDateWithYear("2025-12-31T23:30:00Z")).toBe("Wed 31 Dec 2025");
    expect(formatStaffDateWithYear("2026-09-30T23:30:00Z")).toBe("Thu 1 Oct 2026");
  });

  it("writes dates with the weekday, never as digits that read two ways", () => {
    expect(formatStaffDate("2026-11-12T13:05:00Z", NOW)).toBe("Thu 12 Nov");
  });

  it("adds the year to a date only when it is not this year's", () => {
    expect(formatStaffDate("2025-12-31T23:30:00Z", NOW)).toBe("Wed 31 Dec 2025");
    expect(formatStaffDate("2026-12-31T12:00:00Z", NOW)).toBe("Thu 31 Dec");
  });

  it("writes September as Sep so every month is three letters", () => {
    expect(formatStaffDate("2026-09-30T12:00:00Z", NOW)).toBe("Wed 30 Sep");
    expect(formatStaffDateTime("2026-09-30T12:00:00Z", NOW)).toBe("Wed 30 Sep, 13:00 BST");
    expect(
      staffShortDateFormat({ day: "numeric", month: "short" }).format(
        new Date("2026-09-03T12:00:00Z"),
      ),
    ).toBe("3 Sep");
  });

  it("shows London time on a 24-hour clock, whatever the zone of the input", () => {
    expect(formatStaffTime("2026-10-24T13:05:00Z")).toBe("14:05");
    expect(formatStaffTime("2026-12-01T21:30:00Z")).toBe("21:30");
    expect(formatStaffTime("2026-10-24T13:05:00Z", { zoneLabel: true })).toBe("14:05 BST");
  });

  it("labels British Summer Time and Greenwich Mean Time", () => {
    expect(londonZoneLabel("2026-10-24T13:05:00Z")).toBe("BST");
    expect(londonZoneLabel("2026-10-25T13:05:00Z")).toBe("GMT");
  });

  it("writes the one date style: weekday, day and month, 24-hour time and zone", () => {
    expect(formatStaffDateTime("2026-11-12T04:49:00Z", NOW)).toBe("Thu 12 Nov, 04:49 GMT");
    expect(formatStaffDateTime("2026-07-14T13:05:00Z", NOW)).toBe("Tue 14 Jul, 14:05 BST");
  });

  it("shows only the time for today in London, and the date style for any other day", () => {
    const now = "2026-07-14T09:00:00Z";
    expect(formatStaffTimeOrDateTime("2026-07-14T12:00:00Z", now)).toBe("13:00 BST");
    expect(formatStaffTimeOrDateTime("2026-12-08T13:00:00Z", "2026-12-07T09:00:00Z")).toBe(
      "Tue 8 Dec, 13:00 GMT",
    );
    expect(formatStaffTimeOrDateTime("2026-12-07T13:00:00Z", "2026-12-07T09:00:00Z")).toBe(
      "13:00 GMT",
    );
    // 23:30 UTC in summer is already tomorrow in London.
    expect(formatStaffTimeOrDateTime("2026-07-14T23:30:00Z", now)).toBe("Wed 15 Jul, 00:30 BST");
  });

  it("adds the year only when it is not this year's", () => {
    expect(formatStaffDateTime("2025-12-31T23:30:00Z", NOW)).toBe("Wed 31 Dec 2025, 23:30 GMT");
    expect(formatStaffDateTime("2026-12-31T23:30:00Z", NOW)).toBe("Thu 31 Dec, 23:30 GMT");
  });

  it("reads the day in London, not UTC, across midnight", () => {
    expect(formatStaffDateTime("2026-07-14T23:30:00Z", "2026-07-14T12:00:00Z")).toBe(
      "Wed 15 Jul, 00:30 BST",
    );
  });

  it("returns unreadable input unchanged rather than inventing a date", () => {
    expect(formatStaffDate("not a date")).toBe("not a date");
    expect(formatStaffDateTime("not a date")).toBe("not a date");
    expect(formatStaffDateTime("")).toBe("");
  });

  it("says how long ago, for activity", () => {
    const now = "2026-10-24T13:05:00Z";
    expect(formatStaffRelative("2026-10-24T13:04:50Z", now)).toBe("just now");
    expect(formatStaffRelative("2026-10-24T13:02:00Z", now)).toBe("3 minutes ago");
    expect(formatStaffRelative("2026-10-23T13:05:00Z", now)).toBe("yesterday");
  });
});

describe("formatStaffMoney", () => {
  it("shows pounds with the symbol and two decimals", () => {
    expect(formatStaffMoney(125000)).toBe("£1,250.00");
    expect(formatStaffMoney(5)).toBe("£0.05");
  });

  it("uses a true minus sign for refunds and other negatives", () => {
    expect(formatStaffMoney(-2000)).toBe("−£20.00");
  });

  it("adds the ISO code after any other currency", () => {
    expect(formatStaffMoney(125000, "eur")).toBe("€1,250.00 EUR");
    expect(formatStaffMoney(-99, "USD")).toBe("−US$0.99 USD");
  });
});

describe("formatStaffNumber", () => {
  it("reads as Number.toLocaleString in en-GB did", () => {
    for (const value of [0, 7, 999, 1000, 1250, 12_345.5, 1_234_567, -4321, 0.05, 1000.1]) {
      expect(formatStaffNumber(value)).toBe(value.toLocaleString("en-GB"));
      expect(formatStaffNumber(value, { minimumFractionDigits: 2 })).toBe(
        value.toLocaleString("en-GB", { minimumFractionDigits: 2 }),
      );
    }
    expect(formatStaffNumber(1250)).toBe("1,250");
  });
});

describe("formatStaffMoneyRange", () => {
  it("writes both ends as formatStaffMoney does, with a spaced en dash", () => {
    expect(formatStaffMoneyRange(200000, 300000)).toBe("£2,000.00 – £3,000.00");
  });

  it("shows pence the same way as a single amount, so a range never drops them", () => {
    expect(formatStaffMoneyRange(50, 125050)).toBe("£0.50 – £1,250.50");
    expect(formatStaffMoneyRange(200000, 300000)).toContain(formatStaffMoney(200000));
  });

  it("gives another currency's ISO code once, after the range", () => {
    expect(formatStaffMoneyRange(100000, 200000, "eur")).toBe("€1,000.00 – €2,000.00 EUR");
  });

  it("shows one amount when both ends are equal", () => {
    expect(formatStaffMoneyRange(150000, 150000)).toBe("£1,500.00");
    expect(formatStaffMoneyRange(150000, 150000, "USD")).toBe("US$1,500.00 USD");
  });

  it("puts ends given high first in order", () => {
    expect(formatStaffMoneyRange(300000, 200000)).toBe("£2,000.00 – £3,000.00");
  });

  it("keeps the true minus on a negative end", () => {
    expect(formatStaffMoneyRange(-2000, 1000)).toBe("−£20.00 – £10.00");
  });
});

describe("formatStaffRoles", () => {
  it("joins roles as a sentence would, in the order given", () => {
    expect(formatStaffRoles(["Cataloguer", "Fulfilment"], "Admin")).toBe(
      "Cataloguer and Fulfilment",
    );
    expect(formatStaffRoles(["Finance", "Sales", "Support"], "Admin")).toBe(
      "Finance, Sales and Support",
    );
  });

  it("shows one role on its own", () => {
    expect(formatStaffRoles(["Catalogue editor"], "Staff")).toBe("Catalogue editor");
  });

  it("drops repeats and blanks", () => {
    expect(formatStaffRoles(["Editor", " Editor ", ""], "Staff")).toBe("Editor");
  });

  it("falls back to the platform role, never 'No staff role'", () => {
    expect(formatStaffRoles([], "Admin")).toBe("Admin");
    expect(formatStaffRoles(["  "], "Admin")).toBe("Admin");
  });
});

describe("formatStaffWholeMoney", () => {
  it("writes a limit in whole pounds, without pence", () => {
    expect(formatStaffWholeMoney(10_000_000)).toBe("£100,000");
    expect(formatStaffWholeMoney(1_000_000)).toBe("£10,000");
    expect(formatStaffWholeMoney(0)).toBe("£0");
  });

  it("names any other currency once", () => {
    expect(formatStaffWholeMoney(500_000, "eur")).toBe("€5,000 EUR");
  });
});
