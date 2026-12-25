import {
  type BidDialogState,
  openBidDialog,
  reduceBidDialog,
} from "@/lib/lot-page/bid-dialog/bid-dialog-state";
import {
  type BidDialogViewInput,
  buildBidDialogView,
} from "@/lib/lot-page/bid-dialog/bid-dialog-view";
import { largeBidCheckFor } from "@auction/domain";
import { describe, expect, it } from "vitest";

const money = (amount: string) => `£${Number(amount).toLocaleString("en-GB")}`;
const ladder = ["7250.00", "7500.00", "7750.00", "9000.00"];

function input(state: BidDialogState, patch: Partial<BidDialogViewInput> = {}): BidDialogViewInput {
  return {
    state,
    lot: { lotNumber: 4, title: "Estuary, evening", artistName: "Anna Whitcombe" },
    ladder,
    modes: ["next", "maximum"],
    terms: { kind: "flat", rate: "0.25" },
    agentLimitLeft: null,
    pricing: {
      lot: {
        auctionType: "english",
        currentPrice: "7000.00",
        startingPrice: "4200.00",
        minBidIncrement: "250.00",
      },
      estimateHigh: "9000",
    },
    accountName: null,
    scheduled: false,
    format: { money },
    ...patch,
  };
}

const idle = () => openBidDialog({ mode: "next", nextBid: "7250.00", ladder });
const choosingMaximum = () => {
  const s = reduceBidDialog(idle(), { type: "chose_mode", mode: "maximum", ladder });
  return reduceBidDialog(s, { type: "chose_maximum", maximum: "9000.00" });
};

describe("bid dialog view", () => {
  it("opens on the next bid with the premium and the total", () => {
    const view = buildBidDialogView(input(idle()));
    expect(view.title).toBe("Place a bid");
    expect(view.description).toBe("Lot 4 · Estuary, evening · Anna Whitcombe");
    expect(view.options?.map((o) => o.label)).toEqual(["Bid £7,250", "Set a maximum bid"]);
    expect(view.maximum).toBeNull();
    expect(view.summary?.rows).toEqual([
      { label: "Your bid", value: "£7,250" },
      { label: "Buyer's premium (25%)", value: "£1,812.5" },
    ]);
    expect(view.summary?.total).toEqual({ label: "Total if you win", value: "£9,062.5" });
    expect(view.confirm).toEqual({ kind: "ready", label: "Confirm bid of £7,250" });
    expect(view.notice).toBeNull();
    expect(view.cancelLabel).toBe("Cancel");
  });

  it("shows the maximum field and works the most the bidder would pay", () => {
    const view = buildBidDialogView(input(choosingMaximum()));
    expect(view.title).toBe("Set a maximum bid");
    expect(view.maximum?.value).toBe("9000.00");
    expect(view.maximum?.choices[0]).toEqual({ value: "7250.00", label: "£7,250" });
    expect(view.summary?.rows[0]).toEqual({ label: "Your maximum", value: "£9,000" });
    expect(view.summary?.total).toEqual({ label: "Most you would pay", value: "£11,250" });
    expect(view.confirm).toEqual({ kind: "ready", label: "Confirm maximum of £9,000" });
  });

  it("offers only a maximum before the lot opens", () => {
    const state = openBidDialog({ mode: "maximum", nextBid: "7250.00", ladder });
    const view = buildBidDialogView(input(state, { modes: ["maximum"], scheduled: true }));
    expect(view.options).toBeNull();
    expect(view.maximum).not.toBeNull();
  });

  it("says a bid is on its way and takes nothing else", () => {
    const view = buildBidDialogView(input(reduceBidDialog(idle(), { type: "submitted" })));
    expect(view.confirm).toEqual({ kind: "submitting", label: "Placing your bid…" });
    const maximum = buildBidDialogView(
      input(reduceBidDialog(choosingMaximum(), { type: "submitted" })),
    );
    expect(maximum.confirm).toEqual({ kind: "submitting", label: "Setting your maximum…" });
    const scheduled = buildBidDialogView(
      input(reduceBidDialog(choosingMaximum(), { type: "submitted" }), { scheduled: true }),
    );
    expect(scheduled.confirm.kind === "submitting" && scheduled.confirm.label).toBe(
      "Saving your maximum…",
    );
  });

  it("shows the new amount and asks again after being outbid while confirming", () => {
    const state = reduceBidDialog(reduceBidDialog(idle(), { type: "submitted" }), {
      type: "failed",
      failure: {
        kind: "refused",
        refusal: { code: "outbid_during_confirm", details: { nextBidAmount: "7500.00" } },
      },
      ladder: ladder.slice(1),
    });
    const view = buildBidDialogView(input(state, { ladder: ladder.slice(1) }));
    expect(view.notice?.title).toBe("Someone bid £7,250 first");
    expect(view.notice?.detail).toBe(
      "The next bid is now £7,500. Confirm if you'd like to bid it.",
    );
    expect(view.confirm).toEqual({ kind: "ready", label: "Confirm bid of £7,500" });
    expect(view.summary?.total.value).toBe("£9,375");
  });

  it("offers the nearest valid amount and keeps confirm ready", () => {
    const state = reduceBidDialog(idle(), {
      type: "failed",
      failure: {
        kind: "refused",
        refusal: { code: "amount_invalid", details: { nearestValidAmount: "7500.00" } },
      },
      ladder,
    });
    const view = buildBidDialogView(input(state));
    expect(view.notice?.remedy).toEqual({ kind: "use_amount", amount: "7500.00" });
    expect(view.confirm.kind).toBe("ready");
  });

  it("disables confirm and says why when an agent is over their limit", () => {
    const state = reduceBidDialog(idle(), {
      type: "failed",
      failure: {
        kind: "refused",
        refusal: { code: "over_limit", details: { remaining: "5000.00" } },
      },
      ladder,
    });
    const view = buildBidDialogView(input(state));
    expect(view.notice?.title).toBe("This bid is over your limit");
    expect(view.confirm).toEqual({
      kind: "disabled",
      label: "Confirm bid of £7,250",
      reason: "This bid is over your limit",
    });
  });

  it("warns an agent before they press when the limit cannot cover the next bid", () => {
    const view = buildBidDialogView(input(idle(), { agentLimitLeft: "5000.00", ladder: [] }));
    expect(view.notice?.remedy).toEqual({ kind: "limit_help" });
    expect(view.confirm.kind).toBe("disabled");
  });

  it("names the organisation and what is left of its limit", () => {
    const view = buildBidDialogView(
      input(idle(), { accountName: "Northbank Gallery", agentLimitLeft: "18500.00" }),
    );
    expect(view.accountNote).toEqual({
      title: "Bidding for Northbank Gallery",
      detail: "£18,500 left of your limit for this sale.",
    });
    expect(view.confirm.kind).toBe("ready");
  });

  it("never shows two different limit figures: the server's refusal updates the account note", () => {
    const state = reduceBidDialog(idle(), {
      type: "failed",
      failure: {
        kind: "refused",
        refusal: { code: "over_limit", details: { remaining: "5000.00" } },
      },
      ladder,
    });
    const view = buildBidDialogView(
      input(state, { accountName: "Northbank Gallery", agentLimitLeft: "18500.00" }),
    );
    const text = [view.notice?.detail, view.accountNote?.detail].join(" ");
    const figures = new Set(text.match(/£[\d,]+(?= left of your limit)/g));
    expect(figures).toEqual(new Set(["£5,000"]));
  });

  it("offers a retry after the connection dropped", () => {
    const state = reduceBidDialog(idle(), {
      type: "failed",
      failure: { kind: "unreachable" },
      ladder,
    });
    const view = buildBidDialogView(input(state));
    expect(view.notice?.title).toBe("We couldn't confirm your bid");
    expect(view.confirm).toEqual({ kind: "retry", label: "Try again" });
  });

  it("keeps the check out of sight while a lost answer is resent", () => {
    const check = largeBidCheckFor({
      amount: "125000.00",
      nextBid: "7250.00",
      startingPrice: "7000.00",
      estimateHigh: "9000.00",
    });
    if (!check) throw new Error("expected a check");
    const lost = reduceBidDialog(reduceBidDialog(idle(), { type: "asked_check", check }), {
      type: "failed",
      failure: { kind: "unreachable" },
      ladder,
      check,
    });
    expect(buildBidDialogView(input(lost)).check).toBeNull();
    const resending = reduceBidDialog(lost, { type: "submitted" });
    expect(resending.phase).toBe("submitting");
    expect(buildBidDialogView(input(resending)).check).toBeNull();
    // A first send of a yes just given keeps the check on screen, as the bidder saw it.
    const first = reduceBidDialog(reduceBidDialog(idle(), { type: "asked_check", check }), {
      type: "submitted",
    });
    expect(buildBidDialogView(input(first)).check).not.toBeNull();
  });

  it("leaves only Close when the lot has closed", () => {
    const state = reduceBidDialog(idle(), {
      type: "failed",
      failure: { kind: "refused", refusal: { code: "lot_closed", details: {} } },
      ladder,
    });
    const view = buildBidDialogView(input(state));
    expect(view.notice?.title).toBe("Bidding has closed on this lot");
    expect(view.confirm).toEqual({ kind: "none" });
    expect(view.cancelLabel).toBe("Close");
    expect(view.summary).toBeNull();
  });

  it("explains a pending registration and leaves only Close", () => {
    const state = reduceBidDialog(idle(), {
      type: "failed",
      failure: { kind: "refused", refusal: { code: "registration_pending", details: {} } },
      ladder,
    });
    const view = buildBidDialogView(input(state));
    expect(view.notice?.title).toBe("Registration pending");
    expect(view.confirm.kind).toBe("none");
  });

  it("sends an unregistered bidder to register and holds confirm", () => {
    const state = reduceBidDialog(idle(), {
      type: "failed",
      failure: { kind: "refused", refusal: { code: "registration_required", details: {} } },
      ladder,
    });
    const view = buildBidDialogView(input(state));
    expect(view.notice?.remedy).toEqual({ kind: "register" });
    expect(view.confirm.kind).toBe("disabled");
  });

  it("tells the bidder when the price moved while they looked", () => {
    const state = reduceBidDialog(idle(), { type: "price_moved", nextBid: "7500.00", ladder });
    const view = buildBidDialogView(input(state));
    expect(view.notice?.title).toBe("Someone bid £7,250 first");
    expect(view.confirm).toEqual({ kind: "ready", label: "Confirm bid of £7,500" });
  });

  it("a typed maximum is snapped down, said aloud, and the summary follows it", () => {
    let state = reduceBidDialog(idle(), { type: "chose_mode", mode: "maximum", ladder });
    state = reduceBidDialog(state, { type: "chose_entry", entry: "type" });
    state = reduceBidDialog(state, { type: "typed", text: "49,600" });
    const view = buildBidDialogView(input(state));
    expect(view.maximum?.snapNote).toBe("Your maximum will be £49,500, the nearest valid step.");
    expect(view.amount).toBe("49500.00");
    expect(view.summary?.total.value).toBe("£61,875");
    expect(view.confirm).toEqual({ kind: "ready", label: "Confirm maximum of £49,500" });
  });

  const largeCheck = {
    amount: "95000.00",
    reference: "9000.00",
    referenceKind: "estimate_high" as const,
    token: null,
    expired: false,
  };

  it("replaces the summary with the check for a very large maximum", () => {
    let state = reduceBidDialog(idle(), { type: "chose_mode", mode: "maximum", ladder });
    state = reduceBidDialog(state, { type: "chose_entry", entry: "type" });
    state = reduceBidDialog(state, { type: "typed", text: "95000" });
    state = reduceBidDialog(state, { type: "asked_check", check: largeCheck });
    const view = buildBidDialogView(input(state));
    expect(view.check).toEqual({
      identity: "95000.00|false|",
      title: "Check this amount",
      amountLabel: "£95,000",
      expiredLine: null,
      body: "£95,000 is more than ten times the high estimate of £9,000.",
      consequence: "We bid for you up to £95,000, only as much as needed to keep you in the lead.",
      confirmLabel: "Yes, set £95,000 as my maximum",
      changeLabel: "Change amount",
    });
    expect(view.summary).toBeNull();
    expect(view.confirm).toEqual({ kind: "ready", label: "Yes, set £95,000 as my maximum" });
    expect(view.cancelLabel).toBe("Change amount");
    expect(view.cancelKind).toBe("change_amount");
  });

  it("names the next bid when the lot has no estimate, and the bid's own words for a bid", () => {
    const state = reduceBidDialog(idle(), {
      type: "asked_check",
      check: { ...largeCheck, amount: "56000.00", reference: "7250.00", referenceKind: "next_bid" },
    });
    const view = buildBidDialogView(input(state));
    expect(view.check?.body).toBe("£56,000 is more than ten times the next bid of £7,250.");
    expect(view.check?.consequence).toBe("If you win, you pay £56,000 plus the buyer's premium.");
    expect(view.check?.confirmLabel).toBe("Yes, bid £56,000");
  });

  it("says 'leave' for a maximum left for the room or before the lot opens", () => {
    let state = openBidDialog({ mode: "maximum", nextBid: "7250.00", ladder });
    state = reduceBidDialog(state, { type: "asked_check", check: largeCheck });
    const scheduled = buildBidDialogView(input(state, { modes: ["maximum"], scheduled: true }));
    expect(scheduled.check?.confirmLabel).toBe("Yes, leave £95,000 as my maximum");
    const inRoom = buildBidDialogView(input(state, { modes: ["maximum"], inRoom: true }));
    expect(inRoom.check?.confirmLabel).toBe("Yes, leave £95,000 as my maximum");
  });

  it("says the check timed out when the server asked again", () => {
    const state = reduceBidDialog(idle(), {
      type: "asked_check",
      check: { ...largeCheck, token: "t-2", expired: true },
    });
    expect(buildBidDialogView(input(state)).check?.expiredLine).toBe(
      "This check timed out. Look at the amount again and confirm it.",
    );
  });

  it("ends the check when the amount changes", () => {
    let state = reduceBidDialog(idle(), { type: "chose_mode", mode: "maximum", ladder });
    state = reduceBidDialog(state, { type: "asked_check", check: largeCheck });
    state = reduceBidDialog(state, { type: "chose_maximum", maximum: "7500.00" });
    const view = buildBidDialogView(input(state));
    expect(view.check).toBeNull();
    expect(view.summary).not.toBeNull();
    expect(view.cancelKind).toBe("close");
  });

  it("keeps the check on screen, with the button busy, while the bid is on its way", () => {
    const asked = reduceBidDialog(idle(), { type: "asked_check", check: largeCheck });
    const view = buildBidDialogView(input(reduceBidDialog(asked, { type: "submitted" })));
    expect(view.check).not.toBeNull();
    // The buttons keep the check's words, so nothing in the footer changes under the bidder.
    expect(view.confirm).toEqual({ kind: "submitting", label: view.check?.confirmLabel });
    expect(view.cancelLabel).toBe(view.check?.changeLabel);
    expect(view.cancelKind).toBe("change_amount");
  });

  it("shows the ceiling refusal for a maximum, with the highest amount and both ways on", () => {
    let state = reduceBidDialog(idle(), { type: "chose_mode", mode: "maximum", ladder });
    state = reduceBidDialog(state, {
      type: "failed",
      ladder,
      failure: {
        kind: "refused",
        refusal: {
          code: "above_ceiling",
          details: { ceiling: "100000000.00", maxAllowed: "99999000.00" },
        },
      },
    });
    const view = buildBidDialogView(input(state));
    expect(view.notice).toMatchObject({
      title: "This amount is too high to bid online",
      detail:
        "lax bid accepts bids up to £100,000,000 on this lot. The highest you can bid is £99,999,000. To bid more, contact client services.",
      remedy: { kind: "contact_client_services", canChange: true },
    });
    expect(view.confirm.kind).toBe("disabled");
  });

  it("shows a lot at its limit, with no amount to change", () => {
    const state = reduceBidDialog(idle(), {
      type: "failed",
      ladder,
      failure: {
        kind: "refused",
        refusal: {
          code: "above_ceiling",
          details: { ceiling: "100000000.00", reason: "lot_at_ceiling" },
        },
      },
    });
    const view = buildBidDialogView(input(state));
    expect(view.notice).toMatchObject({
      title: "This lot is at its online bidding limit",
      detail:
        "The next bid would be above £100,000,000, the most lax bid accepts on this lot. Contact client services to bid.",
      remedy: { kind: "contact_client_services", canChange: false },
    });
  });

  it("holds confirm for an empty, invalid or too-low typed amount", () => {
    let state = reduceBidDialog(idle(), { type: "chose_mode", mode: "maximum", ladder });
    state = reduceBidDialog(state, { type: "chose_entry", entry: "type" });
    expect(buildBidDialogView(input(state)).confirm.kind).toBe("disabled");
    state = reduceBidDialog(state, { type: "typed", text: "lots" });
    expect(buildBidDialogView(input(state)).maximum?.error).toContain("Enter an amount in pounds");
    state = reduceBidDialog(state, { type: "typed", text: "100" });
    expect(buildBidDialogView(input(state)).maximum?.error).toBe(
      "Enter at least £7,250, the next bid.",
    );
  });

  it("an agent typing past their limit gets the over-limit notice before confirming", () => {
    let state = reduceBidDialog(idle(), { type: "chose_mode", mode: "maximum", ladder });
    state = reduceBidDialog(state, { type: "chose_entry", entry: "type" });
    state = reduceBidDialog(state, { type: "typed", text: "9500" });
    const view = buildBidDialogView(input(state, { agentLimitLeft: "9000.00" }));
    expect(view.notice?.remedy).toEqual({ kind: "limit_help" });
    expect(view.confirm.kind).toBe("disabled");
  });

  it("shows no summary when the premium terms are missing", () => {
    expect(buildBidDialogView(input(idle(), { terms: null })).summary).toBeNull();
  });

  it("an in-room lot's dialog is an absentee bid the room bids for the bidder", () => {
    const state = openBidDialog({ mode: "maximum", nextBid: "7250.00", ladder });
    const view = buildBidDialogView(
      input(state, { modes: ["maximum"], scheduled: true, inRoom: true }),
    );
    expect(view.title).toBe("Leave an absentee bid");
    expect(view.options).toBeNull();
    expect(view.maximumNote).toBe(
      "We bid for you in the room, up to your maximum, until the sale starts.",
    );
  });

  it("is titled as a change when it is opened from the change action", () => {
    const state = openBidDialog({ mode: "maximum", nextBid: "7250.00", ladder });
    const view = buildBidDialogView(
      input(state, { modes: ["maximum"], scheduled: true, inRoom: true, changing: true }),
    );
    expect(view.title).toBe("Change absentee bid");
  });

  it("shows an agent's limit left on an in-room absentee bid, as it does online", () => {
    const state = openBidDialog({ mode: "maximum", nextBid: "7250.00", ladder });
    const view = buildBidDialogView(
      input(state, {
        modes: ["maximum"],
        scheduled: true,
        inRoom: true,
        accountName: "Acme Ltd",
        agentLimitLeft: "20000.00",
      }),
    );
    expect(view.accountNote?.detail).toMatch(/left of your limit for this sale/);
  });

  it("keeps the online wording for every other lot", () => {
    const view = buildBidDialogView(input(idle()));
    expect(view.maximumNote).toMatch(/from the opening/);
  });
});

describe("bid dialog view: the placed state", () => {
  const phase = (state: BidDialogState, next: "submitting" | "placed") => {
    const submitted = reduceBidDialog(state, { type: "submitted" });
    return next === "placed" ? reduceBidDialog(submitted, { type: "placed" }) : submitted;
  };

  it("keeps saying the bid is on its way while it is sent, and says it is in once it is", () => {
    expect(buildBidDialogView(input(phase(idle(), "submitting"))).confirm).toEqual({
      kind: "submitting",
      label: "Placing your bid…",
    });
    expect(buildBidDialogView(input(phase(idle(), "placed"))).confirm).toEqual({
      kind: "placed",
      label: "Bid placed",
    });
  });

  it("words a maximum as set, or saved when the sale has not opened", () => {
    expect(buildBidDialogView(input(phase(choosingMaximum(), "placed"))).confirm).toEqual({
      kind: "placed",
      label: "Maximum set",
    });
    expect(
      buildBidDialogView(input(phase(choosingMaximum(), "placed"), { scheduled: true })).confirm,
    ).toEqual({ kind: "placed", label: "Maximum saved" });
  });
});
