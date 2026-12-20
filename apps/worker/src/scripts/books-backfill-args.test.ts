import { describe, expect, it } from "vitest";
import { londonDayStart, parseBackfillArgs } from "./books-backfill-args.js";

describe("books backfill command options", () => {
  it("reads a day as 00:00 London, in winter and in summer", () => {
    expect(londonDayStart("2027-01-01").toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(londonDayStart("2027-04-01").toISOString()).toBe("2027-03-31T23:00:00.000Z");
    expect(() => londonDayStart("01/01/2027")).toThrow();
  });

  it("reads a backfill window, product and resume point", () => {
    const input = parseBackfillArgs([
      "--product",
      "shop",
      "--from",
      "2027-01-01",
      "--to",
      "2027-01-08T00:00:00Z",
      "--after",
      "42",
    ]);
    expect(input).toMatchObject({
      product: "shop",
      afterId: 42,
      limit: 200,
      maxUnsent: 125,
      dryRun: false,
    });
    expect(input.from.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(() => parseBackfillArgs(["--product", "xero", "--from", "a", "--to", "b"])).toThrow();
    expect(() =>
      parseBackfillArgs(["--product", "shop", "--from", "2027-01-01", "--to", "soon"]),
    ).toThrow("--to");
  });

  it("refuses the cutover bound it no longer takes", () => {
    expect(() =>
      parseBackfillArgs([
        "--product",
        "shop",
        "--not-before",
        "2027-01-01",
        "--from",
        "2027-01-01",
        "--to",
        "2027-01-08",
      ]),
    ).toThrow("unknown");
  });

  it("sizes the unsent queue from the daily call budget and fails on an invalid budget", () => {
    const args = ["--product", "bid", "--from", "2027-01-01", "--to", "2027-01-08"];
    expect(parseBackfillArgs(args, { ZOHO_BOOKS_DAILY_CALL_BUDGET: "2000" }).maxUnsent).toBe(250);
    expect(parseBackfillArgs(args, { ZOHO_BOOKS_DAILY_CALL_BUDGET: " " }).maxUnsent).toBe(125);
    for (const bad of ["abc", "0", "-5", "1.5", "1000001"]) {
      expect(() => parseBackfillArgs(args, { ZOHO_BOOKS_DAILY_CALL_BUDGET: bad })).toThrow(
        "zoho_books_config_zoho_books_daily_call_budget_invalid",
      );
    }
  });
});
