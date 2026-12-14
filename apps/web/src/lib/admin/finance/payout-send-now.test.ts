import { describe, expect, it } from "vitest";
import {
  SEND_NOW_UNREACHABLE,
  type SendNowState,
  sendNowClosedReason,
  sendNowConfirmLabel,
  sendNowFailureNotice,
  sendNowPreviewSchema,
  sendNowSuccessMessage,
  sendNowTitle,
} from "./payout-send-now";

describe("Send now copy", () => {
  it("names the amount and the seller, as the pay dialog is drawn", () => {
    expect(sendNowTitle("£8,467.00", "Marchmont Watches Ltd")).toBe(
      "Pay £8,467.00 to Marchmont Watches Ltd with Stripe?",
    );
    expect(sendNowConfirmLabel("£8,467.00")).toBe("Pay £8,467.00");
    expect(sendNowSuccessMessage("£8,467.00", "Marchmont Watches Ltd")).toBe(
      "Payout of £8,467.00 to Marchmont Watches Ltd is on its way",
    );
  });
});

describe("sendNowPreviewSchema", () => {
  it("reads an open answer and a closed one", () => {
    expect(
      sendNowPreviewSchema.parse({
        eligible: true,
        netAmount: "480.00",
        currency: "GBP",
        destination: "Stripe account ending 4821",
        transfers: 3,
      }),
    ).toMatchObject({ eligible: true });
    expect(
      sendNowPreviewSchema.parse({ eligible: false, code: "several_sales", message: "Why." }),
    ).toMatchObject({ eligible: false });
  });

  it("refuses an answer that is neither", () => {
    expect(sendNowPreviewSchema.safeParse({ eligible: true }).success).toBe(false);
    expect(sendNowPreviewSchema.safeParse({ code: "x" }).success).toBe(false);
  });
});

describe("sendNowClosedReason", () => {
  const open: SendNowState = {
    status: "ready",
    preview: { eligible: true, netAmount: "1.00", currency: "GBP", destination: "d", transfers: 1 },
  };

  it("is the API's reason when closed, and nothing when open, loading or not applicable", () => {
    expect(
      sendNowClosedReason({
        status: "ready",
        preview: { eligible: false, code: "several_sales", message: "Two sales." },
      }),
    ).toBe("Two sales.");
    expect(sendNowClosedReason(open)).toBeNull();
    expect(sendNowClosedReason({ status: "loading" })).toBeNull();
    expect(sendNowClosedReason(null)).toBeNull();
  });

  it("says so when the check could not be made", () => {
    expect(sendNowClosedReason({ status: "unavailable" })).toBe(SEND_NOW_UNREACHABLE);
  });
});

describe("sendNowFailureNotice", () => {
  it("names who is paying a payout someone else pressed first", () => {
    expect(
      sendNowFailureNotice("already_in_flight", "Already being paid by Sam Reid."),
    ).toMatchObject({
      tone: "danger",
      title: "Already being paid by Sam Reid",
      body: "Nothing was sent by you. Check the payout before doing anything else.",
      final: true,
    });
  });

  it("asks for a fresh look when the figures changed", () => {
    expect(sendNowFailureNotice("figures_changed", "ignored")).toMatchObject({
      tone: "warning",
      title: "The figures changed while you were looking",
      body: "Check the new total and pay again.",
      final: true,
    });
  });

  it("repeats the API's words for a refusal that sent nothing, and lets the person try again", () => {
    expect(
      sendNowFailureNotice("stripe_not_configured", "Stripe isn't connected on this site."),
    ).toMatchObject({
      tone: "danger",
      title: "The payout was not sent",
      body: "Stripe isn't connected on this site.",
      final: false,
    });
  });

  it.each(["stripe_error", "transfer_blocked"])(
    "shows the payout as it is now after %s, since pressing again would only be refused",
    (code) => {
      expect(sendNowFailureNotice(code, "Words.")).toMatchObject({
        title: "The payout was not sent",
        body: "Words.",
        final: true,
      });
    },
  );

  it.each([
    "outcome_unknown",
    "transfer_created_unrecorded",
    "idempotency_in_progress",
    "internal_misconfiguration",
    "something_new",
  ])("never says nothing was sent after %s, and cannot be pressed again", (code) => {
    expect(sendNowFailureNotice(code, "Words.")).toMatchObject({
      tone: "danger",
      title: "Check the payout before doing anything else",
      body: "Words.",
      final: true,
    });
  });

  it.each([
    ["already_in_flight", "Open the payout"],
    ["figures_changed", "See the new total"],
    ["payout_state_changed", "Open the payout"],
    ["stripe_error", "Open the payout"],
  ])("goes on from %s with %s", (code, next) => {
    expect(sendNowFailureNotice(code, "Words.").next).toBe(next);
  });

  it("treats a refusal with no reason as one that may have sent", () => {
    expect(sendNowFailureNotice(undefined, "Words.")).toMatchObject({
      title: "Check the payout before doing anything else",
      final: true,
    });
  });

  it.each([
    "several_sales",
    "needs_second_person",
    "paid_outside_stripe",
    "no_source_payment",
    "charge_too_small",
    "unapproved_extra",
    "nothing_to_send",
    "legacy_transfer",
  ])("says nothing was sent for %s, which is refused before any transfer", (code) => {
    expect(sendNowFailureNotice(code, "Words.")).toMatchObject({
      title: "The payout was not sent",
      final: false,
    });
  });

  it("never says nothing was sent for a payout that was sent in part", () => {
    expect(sendNowFailureNotice("partly_sent", "£300.00 of £480.00 sent")).toMatchObject({
      title: "Check the payout before doing anything else",
      final: true,
    });
  });

  it("says a payout that was sent or changed meanwhile has changed", () => {
    expect(sendNowFailureNotice("payout_state_changed", "Refresh and check it.")).toMatchObject({
      tone: "warning",
      title: "The payout changed",
      body: "Refresh and check it.",
      final: true,
    });
  });
});
