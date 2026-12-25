import { Type } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import { describe, expect, it } from "vitest";
import {
  LaxMoneyEntryV1,
  LaxMoneyResponseV1,
  LaxPortfolioItemV1,
  LaxPortfolioResponseV1,
  parseLaxMoneyResponse,
  parseLaxPortfolioResponse,
} from "./lax-portfolio-contract.v1.js";
import { item, moneyEntry } from "./portfolio-fixtures.test-util.js";

describe("LaxPortfolioItemV1", () => {
  it("accepts a complete item", () => {
    const full = item({
      image: "https://cdn.example/a.jpg",
      paid: { lines: [{ kind: "hammer", amount: 100, currency: "GBP" }] },
      documents: [{ kind: "invoice", available: true, href: "/i/1" }],
      actions: [{ kind: "view", href: "/lots/1" }],
    });
    expect(Value.Check(LaxPortfolioItemV1, full)).toBe(true);
  });

  it.each([
    ["a float amount", { paid: { lines: [{ kind: "hammer", amount: 1.5, currency: "GBP" }] } }],
    [
      "a lower-case currency",
      { paid: { lines: [{ kind: "hammer", amount: 1, currency: "gbp" }] } },
    ],
    ["an unknown status", { status: "lost" }],
    ["a date without a time", { acquiredAt: "2026-03-01" }],
    ["an unknown business", { business: { key: "lax_stock", legalName: "x" } }],
    ["a negative amount", { paid: { lines: [{ kind: "fees", amount: -1, currency: "GBP" }] } }],
  ])("rejects %s", (_name, patch) => {
    expect(Value.Check(LaxPortfolioItemV1, { ...item(), ...patch })).toBe(false);
  });
});

describe("image preview and plate", () => {
  /**
   * The item shape as it was before `imageBlur` and `imagePlate`: what a reader that has not
   * been updated checks a newer product's response against.
   */
  const ItemBeforePreview = Type.Omit(LaxPortfolioItemV1, ["imageBlur", "imagePlate"]);

  it("stay optional: an older sender's item validates against the new reader", () => {
    const older = item({ image: "https://cdn.example/a.jpg" });
    expect("imageBlur" in older).toBe(false);
    expect(Value.Check(LaxPortfolioItemV1, older)).toBe(true);
    expect(parseLaxPortfolioResponse({ items: [older] })).not.toBeNull();
  });

  it("are accepted when a newer sender fills them", () => {
    const newer = item({
      image: "https://cdn.example/a.jpg",
      imageBlur: "data:image/jpeg;base64,/9j/AAAA",
      imagePlate: "#a1b2c3",
    });
    expect(Value.Check(LaxPortfolioItemV1, newer)).toBe(true);
  });

  it("a newer sender's item validates against the shape from before them", () => {
    const newer = item({
      image: "https://cdn.example/a.jpg",
      imageBlur: "data:image/jpeg;base64,/9j/AAAA",
      imagePlate: "#a1b2c3",
    });
    expect(Value.Check(ItemBeforePreview, newer)).toBe(true);
    expect(Value.Check(ItemBeforePreview, item())).toBe(true);
  });

  it("must be text, so a stray value is the only thing that fails an item", () => {
    expect(Value.Check(LaxPortfolioItemV1, { ...item(), imageBlur: 12 })).toBe(false);
    expect(Value.Check(LaxPortfolioItemV1, { ...item(), imagePlate: null })).toBe(false);
  });
});

describe("edition and document label", () => {
  it("stay optional, so a product that does not send them still validates", () => {
    expect(Value.Check(LaxPortfolioItemV1, item())).toBe(true);
    expect(
      Value.Check(
        LaxPortfolioItemV1,
        item({ documents: [{ kind: "certificate", available: false }] }),
      ),
    ).toBe(true);
  });

  it("accept the print's description and a document's own name", () => {
    expect(
      Value.Check(
        LaxPortfolioItemV1,
        item({
          edition: "No. 7 of 24 · Hand-signed",
          documents: [
            {
              kind: "certificate",
              available: true,
              href: "/documents",
              label: "Certificate of authenticity No. 7/24",
            },
          ],
        }),
      ),
    ).toBe(true);
  });

  it.each([
    ["an empty edition", { edition: "" }],
    ["a non-text edition", { edition: 7 }],
    [
      "an empty document label",
      { documents: [{ kind: "certificate", available: false, label: "" }] },
    ],
  ])("rejects %s", (_name, patch) => {
    expect(Value.Check(LaxPortfolioItemV1, { ...item(), ...patch })).toBe(false);
  });
});

describe("owed", () => {
  const owedItem = (owed: unknown) => ({ ...item({ status: "awaiting_payment" }), owed });

  it("accepts an amount due, with or without a blocker", () => {
    expect(
      Value.Check(LaxPortfolioItemV1, owedItem({ amount: 115_000, currency: "GBP", state: "due" })),
    ).toBe(true);
    expect(
      Value.Check(
        LaxPortfolioItemV1,
        owedItem({ amount: 115_000, currency: "GBP", state: "in_review", blocker: "documents" }),
      ),
    ).toBe(true);
  });

  it("accepts the rest of a part-funded transfer as still to send", () => {
    expect(
      Value.Check(
        LaxPortfolioItemV1,
        owedItem({ amount: 570_100, currency: "GBP", state: "still_to_send" }),
      ),
    ).toBe(true);
  });

  it("stays optional, so an older product still validates", () => {
    expect(Value.Check(LaxPortfolioItemV1, item({ status: "awaiting_payment" }))).toBe(true);
    expect(Value.Check(LaxPortfolioItemV1, item({ status: "payment_confirming" }))).toBe(true);
  });

  it.each([
    ["a float amount", { amount: 1.5, currency: "GBP", state: "due" }],
    ["a negative amount", { amount: -1, currency: "GBP", state: "due" }],
    ["an unknown state", { amount: 1, currency: "GBP", state: "overdue" }],
    ["an unknown blocker", { amount: 1, currency: "GBP", state: "in_review", blocker: "kyc" }],
    ["a lower-case currency", { amount: 1, currency: "gbp", state: "due" }],
  ])("rejects %s", (_name, owed) => {
    expect(Value.Check(LaxPortfolioItemV1, owedItem(owed))).toBe(false);
  });
});

describe("LaxMoneyEntryV1", () => {
  it("accepts a valid entry and rejects an unknown direction", () => {
    expect(Value.Check(LaxMoneyEntryV1, moneyEntry())).toBe(true);
    expect(Value.Check(LaxMoneyEntryV1, { ...moneyEntry(), direction: "netted" })).toBe(false);
    expect(Value.Check(LaxMoneyEntryV1, { ...moneyEntry(), direction: "refunded_to_buyer" })).toBe(
      true,
    );
  });

  it("marks an amount owed as the rest of a part-funded transfer, and only with a boolean", () => {
    const owed = { ...moneyEntry(), direction: "owed_by_you", status: "pending" };
    expect(Value.Check(LaxMoneyEntryV1, { ...owed, stillToSend: true })).toBe(true);
    expect(Value.Check(LaxMoneyEntryV1, owed)).toBe(true);
    expect(Value.Check(LaxMoneyEntryV1, { ...owed, stillToSend: "yes" })).toBe(false);
  });
});

describe("money entry product", () => {
  it("is optional, so a payload from before the field stays valid", () => {
    expect(Value.Check(LaxMoneyEntryV1, moneyEntry())).toBe(true);
    expect(Value.Check(LaxMoneyResponseV1, { entries: [moneyEntry()] })).toBe(true);
  });

  it.each(["bid", "shop", "art"])("accepts %s", (product) => {
    expect(Value.Check(LaxMoneyEntryV1, { ...moneyEntry(), product })).toBe(true);
  });

  it("rejects a product LAX does not have", () => {
    expect(Value.Check(LaxMoneyEntryV1, { ...moneyEntry(), product: "stock" })).toBe(false);
  });
});

describe("portfolio and money responses", () => {
  it("accepts an empty list, with or without the partial flag", () => {
    expect(Value.Check(LaxPortfolioResponseV1, { items: [] })).toBe(true);
    expect(Value.Check(LaxPortfolioResponseV1, { items: [], partial: true })).toBe(true);
    expect(Value.Check(LaxMoneyResponseV1, { entries: [moneyEntry()] })).toBe(true);
  });

  it("rejects a response whose rows break the item contract", () => {
    expect(Value.Check(LaxPortfolioResponseV1, { items: [{ ...item(), status: "lost" }] })).toBe(
      false,
    );
    expect(Value.Check(LaxMoneyResponseV1, { entries: [{ ...moneyEntry(), amount: 1.5 }] })).toBe(
      false,
    );
  });
});

describe("document kinds", () => {
  it("accepts a payout statement", () => {
    const withStatement = item({
      documents: [{ kind: "payout_statement", available: true, href: "/payouts" }],
    });
    expect(Value.Check(LaxPortfolioItemV1, withStatement)).toBe(true);
  });
});

describe("response parsers", () => {
  it("return a valid body unchanged and null for anything off-contract", () => {
    const portfolio = { items: [item()], partial: true };
    expect(parseLaxPortfolioResponse(portfolio)).toBe(portfolio);
    expect(parseLaxPortfolioResponse({ items: [{ ...item(), status: "lost" }] })).toBeNull();
    expect(parseLaxPortfolioResponse(null)).toBeNull();
    const money = { entries: [moneyEntry()] };
    expect(parseLaxMoneyResponse(money)).toBe(money);
    expect(parseLaxMoneyResponse({ entries: [{ ...moneyEntry(), amount: 1.5 }] })).toBeNull();
  });
});
