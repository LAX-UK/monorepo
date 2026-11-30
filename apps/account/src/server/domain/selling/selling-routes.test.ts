import { describe, expect, it } from "vitest";
import { salesStatementCsvHref, salesStatementUnavailableHref } from "./selling-routes";

describe("sales statement links", () => {
  it("adds the period only when it is not all time", () => {
    expect(salesStatementCsvHref("all")).toBe("/account/selling/sales/statement.csv");
    expect(salesStatementCsvHref("last-tax-year")).toBe(
      "/account/selling/sales/statement.csv?period=last-tax-year",
    );
  });

  it("keeps the period on the error page, so Try again asks for the same file", () => {
    expect(salesStatementUnavailableHref("this-tax-year")).toBe(
      "/account/selling/sales/statement-unavailable?period=this-tax-year",
    );
    expect(salesStatementUnavailableHref("all")).toBe(
      "/account/selling/sales/statement-unavailable",
    );
  });
});
