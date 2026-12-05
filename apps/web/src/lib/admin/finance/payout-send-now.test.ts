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
    preview: { eligible: true, netAmount: "1.00", currency: "GBP", destination: "d" },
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
    expect(sendNowFailureNotice("already_in_flight", "Already being paid by Sam Reid.")).toEqual({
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

  it("repeats the API's words for any other refusal, and lets the person try again", () => {
    expect(sendNowFailureNotice("stripe_error", "Stripe declined the transfer.")).toEqual({
      tone: "danger",
      title: "The payout was not sent",
      body: "Stripe declined the transfer.",
      final: false,
    });
    expect(sendNowFailureNotice(undefined, "Something").final).toBe(false);
  });
});
