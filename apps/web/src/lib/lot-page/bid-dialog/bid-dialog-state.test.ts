import {
  type BidDialogState,
  openBidDialog,
  reduceBidDialog,
} from "@/lib/lot-page/bid-dialog/bid-dialog-state";
import { describe, expect, it } from "vitest";

const ladder = ["7250.00", "7500.00", "7750.00"];
const opened = (): BidDialogState => openBidDialog({ mode: "next", nextBid: "7250.00", ladder });

describe("bid dialog state", () => {
  it("opens on the next bid with the lowest maximum ready", () => {
    expect(opened()).toEqual({
      phase: "choosing",
      mode: "next",
      shownNextBid: "7250.00",
      maximum: "7250.00",
      entry: "choose",
      typedText: "",
      check: null,
      failure: null,
      attempt: 0,
      resending: false,
    });
  });

  it("switches to choosing a maximum and keeps the choice while it is still on the ladder", () => {
    const choosing = reduceBidDialog(opened(), { type: "chose_mode", mode: "maximum", ladder });
    expect(choosing.mode).toBe("maximum");
    const picked = reduceBidDialog(choosing, { type: "chose_maximum", maximum: "7750.00" });
    expect(picked.maximum).toBe("7750.00");
    expect(picked.attempt).toBeGreaterThan(choosing.attempt);
  });

  it("goes through submitting to placed", () => {
    const submitting = reduceBidDialog(opened(), { type: "submitted" });
    expect(submitting.phase).toBe("submitting");
    expect(reduceBidDialog(submitting, { type: "placed" }).phase).toBe("placed");
  });

  it("freezes the choices while a bid is on its way", () => {
    const submitting = reduceBidDialog(opened(), { type: "submitted" });
    expect(reduceBidDialog(submitting, { type: "chose_maximum", maximum: "7750.00" })).toBe(
      submitting,
    );
    expect(reduceBidDialog(submitting, { type: "price_moved", nextBid: "7500.00", ladder })).toBe(
      submitting,
    );
  });

  it("shows the new next bid after being outbid while confirming, and asks again", () => {
    const submitting = reduceBidDialog(opened(), { type: "submitted" });
    const failed = reduceBidDialog(submitting, {
      type: "failed",
      failure: {
        kind: "refused",
        refusal: { code: "outbid_during_confirm", details: { nextBidAmount: "7500.00" } },
      },
      ladder: ladder.slice(1),
    });
    expect(failed.phase).toBe("choosing");
    expect(failed.shownNextBid).toBe("7500.00");
    expect(failed.failure).toEqual({ kind: "moved", seenNextBid: "7250.00", nextBid: "7500.00" });
  });

  it("keeps the attempt after a dropped connection so the retry reuses the same key", () => {
    const submitting = reduceBidDialog(opened(), { type: "submitted" });
    const failed = reduceBidDialog(submitting, {
      type: "failed",
      failure: { kind: "unreachable" },
      ladder,
    });
    expect(failed.attempt).toBe(submitting.attempt);
    expect(failed.phase).toBe("choosing");
  });

  it("starts a new attempt after a refusal, since the bid will differ", () => {
    const submitting = reduceBidDialog(opened(), { type: "submitted" });
    const failed = reduceBidDialog(submitting, {
      type: "failed",
      failure: { kind: "rejected", message: null },
      ladder,
    });
    expect(failed.attempt).toBe(submitting.attempt + 1);
  });

  it("tells the bidder when someone bids while the dialog is open, naming what they saw", () => {
    const moved = reduceBidDialog(opened(), {
      type: "price_moved",
      nextBid: "7500.00",
      ladder: ladder.slice(1),
    });
    expect(moved.shownNextBid).toBe("7500.00");
    expect(moved.failure).toEqual({ kind: "moved", seenNextBid: "7250.00", nextBid: "7500.00" });
    expect(moved.maximum).toBe("7500.00");
  });

  it("ignores a price that has not moved", () => {
    const state = opened();
    expect(reduceBidDialog(state, { type: "price_moved", nextBid: "7250.00", ladder })).toBe(state);
  });

  it("applies the nearest valid amount to the next bid or the maximum", () => {
    const next = reduceBidDialog(opened(), { type: "used_amount", amount: "7500.00" });
    expect(next.shownNextBid).toBe("7500.00");
    expect(next.failure).toBeNull();
    const choosing = reduceBidDialog(opened(), { type: "chose_mode", mode: "maximum", ladder });
    expect(reduceBidDialog(choosing, { type: "used_amount", amount: "7750.00" }).maximum).toBe(
      "7750.00",
    );
  });

  it("clears a notice when dismissed", () => {
    const failed = reduceBidDialog(opened(), {
      type: "failed",
      failure: { kind: "unreachable" },
      ladder,
    });
    expect(reduceBidDialog(failed, { type: "dismissed_notice" }).failure).toBeNull();
  });

  describe("the check for a large amount", () => {
    const check = {
      amount: "95000.00",
      reference: "9000.00",
      referenceKind: "estimate_high" as const,
      token: null,
      expired: false,
    };
    const asked = () => reduceBidDialog(opened(), { type: "asked_check", check });

    it("keeps the check, with the token it was sent with, when the answer never arrives", () => {
      const sent = { ...check, token: "tok-1" };
      const submitting = reduceBidDialog(asked(), { type: "submitted" });
      const failed = reduceBidDialog(submitting, {
        type: "failed",
        failure: { kind: "unreachable" },
        ladder,
        check: sent,
      });
      expect(failed.check).toEqual(sent);
      expect(failed.attempt).toBe(submitting.attempt);
      const refused = reduceBidDialog(submitting, {
        type: "failed",
        failure: { kind: "rejected", message: null },
        ladder,
        check: sent,
      });
      expect(refused.check).toBeNull();
    });

    it("holds the check until the amount changes, then drops it", () => {
      expect(asked().check).toEqual(check);
      const picking = reduceBidDialog(asked(), { type: "chose_mode", mode: "maximum", ladder });
      expect(picking.check).toBeNull();
      const typed = reduceBidDialog(asked(), { type: "typed", text: "1" });
      expect(typed.check).toBeNull();
      expect(reduceBidDialog(asked(), { type: "changed_amount" }).check).toBeNull();
    });

    it("takes a new attempt, so a new key, when the check is dropped", () => {
      const before = asked();
      const dropped = reduceBidDialog(before, { type: "changed_amount" });
      expect(dropped.check).toBeNull();
      expect(dropped.attempt).toBe(before.attempt + 1);
      // With no check there is nothing to drop and nothing changes.
      expect(reduceBidDialog(dropped, { type: "changed_amount" })).toBe(dropped);
    });

    it("drops the check when the next bid moves under the bidder", () => {
      const moved = reduceBidDialog(asked(), { type: "price_moved", nextBid: "7500.00", ladder });
      expect(moved.check).toBeNull();
    });

    it("takes the token the server gives when it asks for the check", () => {
      const state = reduceBidDialog(opened(), {
        type: "failed",
        ladder,
        failure: {
          kind: "refused",
          refusal: {
            code: "large_bid_confirm",
            details: {
              amount: "56000.00",
              reference: "5000.00",
              referenceKind: "estimate_high",
              factor: "10",
              confirmationToken: "tok-1",
              expiresAt: "2026-12-21T12:05:00Z",
            },
          },
        },
      });
      expect(state.phase).toBe("choosing");
      expect(state.failure).toBeNull();
      expect(state.check).toEqual({
        amount: "56000.00",
        reference: "5000.00",
        referenceKind: "estimate_high",
        token: "tok-1",
        expired: false,
      });
    });

    it("marks the check as timed out when the server asks again after a token was sent", () => {
      const state = reduceBidDialog(opened(), {
        type: "failed",
        ladder,
        sentToken: true,
        failure: {
          kind: "refused",
          refusal: {
            code: "large_bid_confirm",
            details: {
              amount: "56000.00",
              reference: "5000.00",
              referenceKind: "next_bid",
              confirmationToken: "tok-2",
            },
          },
        },
      });
      expect(state.check).toMatchObject({
        token: "tok-2",
        expired: true,
        referenceKind: "next_bid",
      });
    });

    it("drops the check on any other refusal, so the notice is what the bidder sees", () => {
      const state = reduceBidDialog(asked(), {
        type: "failed",
        ladder,
        failure: { kind: "refused", refusal: { code: "over_limit", details: {} } },
      });
      expect(state.check).toBeNull();
      expect(state.failure).not.toBeNull();
    });
  });
});
