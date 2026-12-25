import { describe, expect, it } from "vitest";
import { type ReinvoiceFacts, checkReinvoice, reinvoiceKey } from "./reinvoice-rules.js";

const base: ReinvoiceFacts = {
  invoice: { id: "inv-1", cancelled: true, totalPence: 120_000 },
  creditedPence: 120_000,
  followedByInvoiceId: null,
  lot: "free",
};

const code = (facts: ReinvoiceFacts) => {
  const result = checkReinvoice(facts);
  return result.ok ? "ok" : result.refusal.code;
};

describe("checkReinvoice", () => {
  it("allows a cancelled invoice credited in full on a free lot, under one key per invoice", () => {
    expect(checkReinvoice(base)).toEqual({ ok: true, value: { key: "reinvoice:inv-1" } });
    expect(reinvoiceKey("inv-1")).toBe("reinvoice:inv-1");
  });

  it("refuses an invoice that still stands", () => {
    expect(code({ ...base, invoice: { ...base.invoice, cancelled: false } })).toBe("not_cancelled");
  });

  it("refuses until the credit note is issued, and when it covers only part", () => {
    expect(code({ ...base, creditedPence: 0 })).toBe("not_credited");
    expect(code({ ...base, creditedPence: 50_000 })).toBe("partly_credited");
    expect(code({ ...base, creditedPence: 130_000 })).toBe("partly_credited");
  });

  it("refuses when a new invoice already follows, before anything else about the lot", () => {
    expect(code({ ...base, followedByInvoiceId: "inv-2", lot: "sold_again" })).toBe(
      "already_followed",
    );
  });

  it("refuses a lot that went back to inventory, has an open offer or was sold again", () => {
    expect(code({ ...base, lot: "returned_to_inventory" })).toBe("lot_returned_to_inventory");
    expect(code({ ...base, lot: "offer_open" })).toBe("offer_open");
    expect(code({ ...base, lot: "sold_again" })).toBe("sold_again");
  });

  it("refuses amounts that are not whole positive pence", () => {
    expect(code({ ...base, invoice: { ...base.invoice, totalPence: 0 } })).toBe("bad_amount");
    expect(code({ ...base, creditedPence: 10.5 })).toBe("bad_amount");
  });
});
