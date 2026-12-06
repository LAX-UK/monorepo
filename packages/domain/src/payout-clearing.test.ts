import { describe, expect, it } from "vitest";
import {
  PAYOUT_PAYMENT_METHODS,
  type PayoutClearingSettings,
  addBusinessDays,
  addCalendarDays,
  clearingFor,
  clearingForInstant,
  earliestPayBy,
  evaluateJoin,
  lineJoinsAtOnce,
  londonDateOfInstant,
  payByStanding,
  payoutPreparationBlockers,
} from "./payout-clearing.js";

const settings = (overrides: Partial<PayoutClearingSettings> = {}): PayoutClearingSettings => ({
  holdDays: { stripe: 7, recorded_bank_transfer: 0, private_sale_bank_reference: 2 },
  settlementPeriodBusinessDays: 10,
  settlementStart: "payment_date",
  ...overrides,
});

describe("addBusinessDays", () => {
  it.each([
    // Design examples: 25 and 28 Dec 2026 are bank holidays.
    ["2026-12-01", 10, "2026-12-15"],
    ["2026-12-14", 10, "2026-12-30"],
    // Zero days is the start day itself, even a weekend.
    ["2026-12-05", 0, "2026-12-05"],
    // A weekend start counts from the next working day.
    ["2026-12-05", 1, "2026-12-07"],
    ["2026-12-06", 1, "2026-12-07"],
    // Friday plus one skips the weekend.
    ["2026-12-04", 1, "2026-12-07"],
    // Across Christmas: Thu 24 -> Tue 29 (25 Fri and 28 Mon are holidays).
    ["2026-12-24", 1, "2026-12-29"],
    // Dec to Jan: 1 Jan 2027 is a Friday bank holiday.
    ["2026-12-31", 1, "2027-01-04"],
    ["2026-12-30", 2, "2027-01-04"],
    // Easter 2027: Good Friday 26 Mar, Easter Monday 29 Mar; BST starts Sun 28 Mar.
    ["2027-03-25", 1, "2027-03-30"],
    ["2027-03-25", 3, "2027-04-01"],
    ["2027-03-26", 1, "2027-03-30"],
    // Spring and summer bank holidays 2026: Mon 4 May, Mon 25 May, Mon 31 Aug.
    ["2026-05-01", 1, "2026-05-05"],
    ["2026-05-22", 1, "2026-05-26"],
    ["2026-08-28", 1, "2026-09-01"],
    // Year with Christmas on a Sunday (2022): 26 and 27 Dec are the holidays.
    ["2022-12-23", 1, "2022-12-28"],
    // Leap day.
    ["2028-02-28", 1, "2028-02-29"],
    ["2028-02-29", 1, "2028-03-01"],
  ])("%s plus %i working days is %s", (start, days, expected) => {
    expect(addBusinessDays(start, days)).toBe(expected);
  });

  it("refuses a negative or fractional count and a malformed date", () => {
    expect(() => addBusinessDays("2026-12-01", -1)).toThrow(RangeError);
    expect(() => addBusinessDays("2026-12-01", 1.5)).toThrow(RangeError);
    expect(() => addBusinessDays("01/12/2026", 1)).toThrow(RangeError);
  });

  it("never lands on a weekend or a bank holiday, from any start in a year", () => {
    for (let offset = 0; offset < 400; offset++) {
      const start = addCalendarDays("2026-01-01", offset);
      for (const days of [1, 5, 10]) {
        const result = addBusinessDays(start, days);
        const weekday = new Date(`${result}T12:00:00Z`).getUTCDay();
        expect([0, 6]).not.toContain(weekday);
        expect(["2026-12-25", "2026-12-28", "2027-01-01"]).not.toContain(result);
      }
    }
  });

  it("is monotonic: a later start never pays earlier", () => {
    let previous = "";
    for (let offset = 0; offset < 400; offset++) {
      const result = addBusinessDays(addCalendarDays("2026-01-01", offset), 10);
      expect(result >= previous).toBe(true);
      previous = result;
    }
  });
});

describe("addCalendarDays", () => {
  it.each([
    ["2026-12-31", 1, "2027-01-01"],
    ["2027-03-27", 1, "2027-03-28"],
    ["2027-03-28", 1, "2027-03-29"],
    ["2026-03-01", -1, "2026-02-28"],
    ["2028-02-28", 1, "2028-02-29"],
  ])("%s plus %i days is %s", (date, days, expected) => {
    expect(addCalendarDays(date, days)).toBe(expected);
  });
});

describe("payoutPreparationBlockers", () => {
  it("is empty when every setting is set", () => {
    expect(payoutPreparationBlockers(settings())).toEqual([]);
  });

  it("names every hold that is not set", () => {
    const blockers = payoutPreparationBlockers(
      settings({
        holdDays: { stripe: null, recorded_bank_transfer: 0, private_sale_bank_reference: null },
      }),
    );
    expect(blockers).toEqual([
      { code: "hold_unset", method: "stripe" },
      { code: "hold_unset", method: "private_sale_bank_reference" },
    ]);
  });

  it("treats a hold of zero as set, and a negative or fractional hold as unset", () => {
    expect(
      payoutPreparationBlockers(
        settings({
          holdDays: { stripe: 0, recorded_bank_transfer: 0, private_sale_bank_reference: 0 },
        }),
      ),
    ).toEqual([]);
    expect(
      payoutPreparationBlockers(
        settings({
          holdDays: { stripe: -1, recorded_bank_transfer: 0, private_sale_bank_reference: 0 },
        }),
      ),
    ).toHaveLength(1);
    expect(
      payoutPreparationBlockers(
        settings({
          holdDays: { stripe: 1.5, recorded_bank_transfer: 0, private_sale_bank_reference: 0 },
        }),
      ),
    ).toHaveLength(1);
  });

  it("names an unset settlement period and an unset settlement start", () => {
    expect(
      payoutPreparationBlockers(
        settings({ settlementPeriodBusinessDays: null, settlementStart: null }),
      ),
    ).toEqual([{ code: "settlement_period_unset" }, { code: "settlement_start_unset" }]);
  });
});

describe("clearingFor", () => {
  it("counts the settlement period from the payment date", () => {
    expect(clearingFor({ method: "stripe", paidOn: "2026-12-01" }, settings())).toEqual({
      status: "ok",
      paidOn: "2026-12-01",
      clearedOn: "2026-12-08",
      payBy: "2026-12-15",
    });
  });

  it("counts the settlement period from the cleared date when that is the start", () => {
    expect(
      clearingFor(
        { method: "stripe", paidOn: "2026-12-01" },
        settings({ settlementStart: "cleared_date" }),
      ),
    ).toMatchObject({ clearedOn: "2026-12-08", payBy: "2026-12-22" });
  });

  it("uses each method's own hold", () => {
    const base = { paidOn: "2026-12-01" };
    expect(clearingFor({ method: "recorded_bank_transfer", ...base }, settings())).toMatchObject({
      clearedOn: "2026-12-01",
    });
    expect(
      clearingFor({ method: "private_sale_bank_reference", ...base }, settings()),
    ).toMatchObject({
      clearedOn: "2026-12-03",
    });
  });

  it("is not preparable while any setting is unset, whichever method is asked", () => {
    for (const method of PAYOUT_PAYMENT_METHODS) {
      const result = clearingFor(
        { method, paidOn: "2026-12-01" },
        settings({
          holdDays: { stripe: null, recorded_bank_transfer: 0, private_sale_bank_reference: 2 },
        }),
      );
      expect(result).toEqual({
        status: "not_preparable",
        blockers: [{ code: "hold_unset", method: "stripe" }],
      });
    }
  });

  it("is not preparable without a settlement start", () => {
    expect(
      clearingFor({ method: "stripe", paidOn: "2026-12-01" }, settings({ settlementStart: null })),
    ).toEqual({ status: "not_preparable", blockers: [{ code: "settlement_start_unset" }] });
  });

  it("pays by the 30th when the settlement starts on Mon 14 Dec", () => {
    expect(
      clearingFor(
        { method: "recorded_bank_transfer", paidOn: "2026-12-14" },
        settings({
          holdDays: { stripe: 7, recorded_bank_transfer: 0, private_sale_bank_reference: 2 },
        }),
      ),
    ).toMatchObject({ payBy: "2026-12-30" });
  });

  it("a payment on a weekend clears and counts without error", () => {
    expect(clearingFor({ method: "stripe", paidOn: "2026-12-05" }, settings())).toMatchObject({
      clearedOn: "2026-12-12",
      payBy: "2026-12-18",
    });
  });
});

describe("evaluateJoin", () => {
  const cleared = clearingFor({ method: "stripe", paidOn: "2026-12-01" }, settings());

  it("joins on the cleared date and after", () => {
    expect(
      evaluateJoin({ clearing: cleared, disputeOpen: false, termsHeldReason: null }, "2026-12-08"),
    ).toEqual({
      joins: true,
    });
    expect(
      evaluateJoin({ clearing: cleared, disputeOpen: false, termsHeldReason: null }, "2027-02-01"),
    ).toEqual({
      joins: true,
    });
  });

  it("waits the day before it clears", () => {
    expect(
      evaluateJoin({ clearing: cleared, disputeOpen: false, termsHeldReason: null }, "2026-12-07"),
    ).toEqual({
      joins: false,
      blockers: [{ code: "clearing", clearsOn: "2026-12-08" }],
    });
  });

  it("lists every reason together", () => {
    expect(
      evaluateJoin(
        { clearing: cleared, disputeOpen: true, termsHeldReason: "seller agreement not signed" },
        "2026-12-02",
      ),
    ).toEqual({
      joins: false,
      blockers: [
        { code: "clearing", clearsOn: "2026-12-08" },
        { code: "dispute_open" },
        { code: "terms_held", reason: "seller agreement not signed" },
      ],
    });
  });

  it("adds nothing while settings are unset", () => {
    const unset = clearingFor(
      { method: "stripe", paidOn: "2026-12-01" },
      settings({ settlementStart: null }),
    );
    const decision = evaluateJoin(
      { clearing: unset, disputeOpen: false, termsHeldReason: null },
      "2030-01-01",
    );
    expect(decision).toEqual({
      joins: false,
      blockers: [{ code: "settings_unset", blockers: [{ code: "settlement_start_unset" }] }],
    });
  });
});

describe("lineJoinsAtOnce", () => {
  it.each([
    ["sale", false],
    ["refund", true],
    ["dispute", true],
    ["chargeback", true],
    ["adjustment", true],
    ["reversal", true],
    ["platform_credit", true],
  ])("%s -> %s", (kind, expected) => {
    expect(lineJoinsAtOnce(kind)).toBe(expected);
  });
});

describe("earliestPayBy", () => {
  it("is the earliest known date", () => {
    expect(earliestPayBy(["2026-12-15", null, "2026-12-09", "2026-12-30"])).toBe("2026-12-09");
  });

  it("is null with no dates, and a held line's date is untouched by moving", () => {
    expect(earliestPayBy([])).toBeNull();
    expect(earliestPayBy([null])).toBeNull();
    const original = "2026-12-16";
    expect(earliestPayBy([original, "2026-12-30"])).toBe(original);
  });
});

describe("payByStanding", () => {
  it.each([
    // [payBy, today, expected]
    ["2026-12-15", "2026-12-01", { standing: "ok", daysLeft: 14 }],
    ["2026-12-03", "2026-12-01", { standing: "near", daysLeft: 2 }],
    ["2026-12-01", "2026-12-01", { standing: "near", daysLeft: 0 }],
    // Friday today: two working days is Tuesday, so Tuesday is still near, Wednesday is not.
    ["2026-12-08", "2026-12-04", { standing: "near", daysLeft: 4 }],
    ["2026-12-09", "2026-12-04", { standing: "ok", daysLeft: 5 }],
    ["2026-12-01", "2026-12-04", { standing: "late", daysLate: 3 }],
  ])("pay by %s on %s", (payBy, today, expected) => {
    expect(payByStanding(payBy, today)).toEqual(expected);
  });

  it("skips bank holidays when working out near", () => {
    // Thursday 24 Dec: two working days on is Wed 30 Dec (25 and 28 are holidays).
    expect(payByStanding("2026-12-30", "2026-12-24")).toMatchObject({ standing: "near" });
    expect(payByStanding("2026-12-31", "2026-12-24")).toMatchObject({ standing: "ok" });
  });
});

describe("londonDateOfInstant (clock changes)", () => {
  it.each([
    // Winter (GMT): the UTC date is the London date.
    ["2026-12-01T23:30:00Z", "2026-12-01"],
    ["2026-12-01T00:00:00Z", "2026-12-01"],
    // Summer (BST): 23:30 UTC is already the next day in London.
    ["2026-07-01T23:30:00Z", "2026-07-02"],
    ["2026-07-01T22:59:00Z", "2026-07-01"],
    // Spring change, Sun 28 Mar 2027 at 01:00 UTC.
    ["2027-03-27T23:30:00Z", "2027-03-27"],
    ["2027-03-28T00:30:00Z", "2027-03-28"],
    ["2027-03-28T01:30:00Z", "2027-03-28"],
    ["2027-03-28T23:30:00Z", "2027-03-29"],
    // Autumn change, Sun 25 Oct 2026 at 01:00 UTC.
    ["2026-10-24T23:30:00Z", "2026-10-25"],
    ["2026-10-25T00:30:00Z", "2026-10-25"],
    ["2026-10-25T23:30:00Z", "2026-10-25"],
    ["2026-10-26T00:30:00Z", "2026-10-26"],
  ])("%s is %s in London", (instant, expected) => {
    expect(londonDateOfInstant(new Date(instant))).toBe(expected);
  });

  it("counts a late summer capture from the next London day", () => {
    const result = clearingForInstant(
      { method: "stripe", paidAt: new Date("2026-07-01T23:30:00Z") },
      settings(),
    );
    expect(result).toMatchObject({ status: "ok", paidOn: "2026-07-02", clearedOn: "2026-07-09" });
  });

  it("is not preparable from an instant while settings are unset", () => {
    expect(
      clearingForInstant(
        { method: "stripe", paidAt: new Date("2026-07-01T23:30:00Z") },
        settings({ settlementStart: null }),
      ).status,
    ).toBe("not_preparable");
  });
});
