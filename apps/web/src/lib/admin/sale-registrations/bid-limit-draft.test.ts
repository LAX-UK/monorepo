import { parsePoundsToPence } from "@auction/ui/lib/money-parse";
import { describe, expect, it } from "vitest";
import { BID_LIMIT_MESSAGES, readBidLimitDraft } from "./bid-limit-draft";

const read = (text: string, hasLimit = false) =>
  readBidLimitDraft(parsePoundsToPence(text), { hasLimit });

describe("readBidLimitDraft", () => {
  it("reads whole pounds the way people write them", () => {
    expect(read("50000")).toEqual({ ok: true, bidLimit: 50000 });
    expect(read("£50,000")).toEqual({ ok: true, bidLimit: 50000 });
    expect(read("50,000.00")).toEqual({ ok: true, bidLimit: 50000 });
  });

  it("removes a limit that is set when the field is empty", () => {
    expect(read("  ", true)).toEqual({ ok: true, bidLimit: null });
  });

  it("needs an amount when there is no limit to remove", () => {
    expect(read("")).toEqual({ ok: false, error: BID_LIMIT_MESSAGES.missing });
  });

  it.each(["500.50", "5.001", "5k", "-1"])("refuses %s", (text) => {
    expect(read(text, true)).toEqual({ ok: false, error: BID_LIMIT_MESSAGES.notWholePounds });
  });

  it("refuses zero and amounts the API cannot store", () => {
    expect(read("0")).toEqual({ ok: false, error: BID_LIMIT_MESSAGES.notPositive });
    expect(read("1000000000001")).toEqual({ ok: false, error: BID_LIMIT_MESSAGES.tooLarge });
  });
});
