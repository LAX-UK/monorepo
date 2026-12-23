import { describe, expect, it } from "vitest";
import {
  approveDirectBankRefund,
  lockRefundDestination,
  requestDirectBankRefund,
} from "./buyer-default-rules.js";
import {
  DIRECT_BANK_REFUND_COPY,
  type DirectBankRefundRefusalCode,
  STRIPE_SOURCE_ACCOUNT_UNKNOWN_COPY,
  directBankRefundMessage,
} from "./direct-bank-refund-copy.js";

describe("directBankRefundMessage", () => {
  it("has a sentence for every code, and none that shows the code itself", () => {
    for (const [code, words] of Object.entries(DIRECT_BANK_REFUND_COPY)) {
      expect(words, code).toMatch(/\w/);
      expect(words, code).not.toContain("_");
      expect(directBankRefundMessage(code as DirectBankRefundRefusalCode)).toBe(words);
    }
  });

  it("tells a person to find the source account when it is unknown", () => {
    const refused = lockRefundDestination({
      rail: "stripe_bank_transfer",
      chargeId: "ch_1",
      sender: null,
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.refusal.code).toBe("source_account_unknown");
      expect(directBankRefundMessage(refused.refusal.code)).toMatch(/Find the source account/);
    }
    expect(STRIPE_SOURCE_ACCOUNT_UNKNOWN_COPY).toMatch(/second member of staff/);
  });

  it("explains the requester refusal from the domain's own code", () => {
    const requested = requestDirectBankRefund({
      idempotencyKey: "k1",
      creditNoteReference: "LAX-BID-CN-1",
      refundablePence: 10_000 as never,
      amountPence: 5_000 as never,
      source: { rail: "direct_bank", sender: { sortCode: "123456", accountNumber: "12345678" } },
      reason: "Buyer paid after the default.",
      requestedBy: "staff-a",
      at: "2026-12-23T10:00:00.000Z",
    });
    expect(requested.ok).toBe(true);
    if (!requested.ok) return;
    const refused = approveDirectBankRefund(requested.value, {
      approverId: "staff-a",
      at: "2026-12-23T10:05:00.000Z",
      refundablePence: 10_000 as never,
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(directBankRefundMessage(refused.refusal.code)).toMatch(/different member of staff/);
    }
  });
});
