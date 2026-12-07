import { describe, expect, it } from "vitest";
import {
  type LineTransferDecisionInput,
  decideLineTransfer,
  lineTransferBlockMessage,
} from "./connect-line-transfer-decision.js";
import type { ExistingTransferLike } from "./connect-transfer-decision.js";

const input: LineTransferDecisionInput = {
  transferGroup: "payout:p1",
  payoutId: "p1",
  destinationAccountId: "acct_1",
  amountMinor: 3000,
  currency: "GBP",
  lineId: "l1",
};

const transfer = (over: Partial<ExistingTransferLike> = {}): ExistingTransferLike => ({
  id: "tr_1",
  destination: "acct_1",
  amount: 3000,
  amount_reversed: 0,
  currency: "gbp",
  metadata: { payoutId: "p1", lineId: "l1", disbursementId: "d1", transferKind: "line" },
  ...over,
});

const client = (data: ExistingTransferLike[], hasMore = false) => ({
  transfers: { list: async () => ({ data, has_more: hasMore }) },
});

describe("decideLineTransfer", () => {
  it("creates when the group holds nothing for this line, however much it holds for others", async () => {
    const other = transfer({ id: "tr_x", metadata: { payoutId: "p1", lineId: "l2" } });
    await expect(decideLineTransfer(client([other]), input)).resolves.toEqual({ kind: "create" });
  });

  it("adopts the one transfer that matches and reports which disbursement made it", async () => {
    await expect(decideLineTransfer(client([transfer()]), input)).resolves.toEqual({
      kind: "adopt",
      transfer: { id: "tr_1", disbursementId: "d1" },
    });
  });

  it("adopts a partly reversed transfer: it was sent", async () => {
    const partly = transfer({ amount_reversed: 500 });
    await expect(decideLineTransfer(client([partly]), input)).resolves.toMatchObject({
      kind: "adopt",
    });
  });

  it.each([
    ["amount_mismatch", { amount: 2999 }],
    ["destination_mismatch", { destination: "acct_2" }],
    ["currency_mismatch", { currency: "usd" }],
    ["fully_reversed", { amount_reversed: 3000 }],
    ["payout_mismatch", { metadata: { payoutId: "p9", lineId: "l1" } }],
  ])("blocks on %s", async (reason, over) => {
    await expect(
      decideLineTransfer(client([transfer(over as Partial<ExistingTransferLike>)]), input),
    ).resolves.toMatchObject({ kind: "block", reason });
  });

  it("blocks when two transfers carry the line", async () => {
    const two = [transfer(), transfer({ id: "tr_2" })];
    await expect(decideLineTransfer(client(two), input)).resolves.toMatchObject({
      kind: "block",
      reason: "multiple_transfers",
      transferIds: ["tr_1", "tr_2"],
    });
  });

  it("blocks when the listing cannot be read to the end", async () => {
    await expect(decideLineTransfer(client([], true), input)).resolves.toMatchObject({
      kind: "block",
      reason: "transfer_listing_incomplete",
    });
  });

  it("finds the extra-payments transfer by its marker", async () => {
    const extra = transfer({
      metadata: { payoutId: "p1", transferKind: "extra", disbursementId: "d9" },
    });
    const decision = await decideLineTransfer(client([extra]), { ...input, lineId: null });
    expect(decision).toMatchObject({ kind: "adopt", transfer: { disbursementId: "d9" } });
  });

  it("words a block with the transfers to compare", () => {
    expect(
      lineTransferBlockMessage({ kind: "block", reason: "amount_mismatch", transferIds: ["tr_1"] }),
    ).toBe("transfer_blocked: amount_mismatch (tr_1)");
  });
});
