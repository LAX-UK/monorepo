import { describe, expect, it } from "vitest";
import {
  REINVOICE_STORED_REFUSAL_COPY,
  type ReinvoiceStoredRefusalCode,
  lateMoneyBlockCode,
  reinvoiceRefusalMessage,
} from "./reinvoice-refusal-copy.js";

describe("reinvoiceRefusalMessage", () => {
  it("has words for every stored code, written once", () => {
    for (const [code, words] of Object.entries(REINVOICE_STORED_REFUSAL_COPY)) {
      expect(words, code).toMatch(/\w/);
      expect(reinvoiceRefusalMessage(code as ReinvoiceStoredRefusalCode)).toBe(words);
    }
  });

  it("says a hold and an account that cannot pay in different words", () => {
    expect(reinvoiceRefusalMessage(lateMoneyBlockCode("hold"))).toBe(
      "This money is on hold. Clear the hold before re-invoicing.",
    );
    expect(reinvoiceRefusalMessage(lateMoneyBlockCode("account"))).toBe(
      "This buyer's account cannot take payments. Refund the money from the payments page.",
    );
  });

  it("tells a refund still pending or whole from a part refund that went through", () => {
    expect(reinvoiceRefusalMessage("late_money_refund_pending")).toMatch(
      /Wait until the refund has gone through/,
    );
    expect(reinvoiceRefusalMessage("late_money_refunded")).toBe(
      "This money was refunded. Re-invoice once the refund shows as complete.",
    );
    const part = reinvoiceRefusalMessage("late_money_part_refunded");
    expect(part).toBe(
      "Some of this money was refunded. Refund the rest from the payments page, then re-invoice.",
    );
    for (const code of ["late_money_refund_pending", "late_money_refunded"] as const) {
      expect(reinvoiceRefusalMessage(code)).not.toMatch(/Refund the rest/);
    }
  });

  it("quotes the rule's finding for unreadable money, and takes a domain refusal's own words", () => {
    expect(
      reinvoiceRefusalMessage("late_money_unreadable", "the money came from another buyer"),
    ).toBe(
      "The money that arrived cannot be applied to a new invoice: the money came from another buyer.",
    );
    expect(
      reinvoiceRefusalMessage("already_followed", "A new invoice has already been raised."),
    ).toBe("A new invoice has already been raised.");
  });
});
