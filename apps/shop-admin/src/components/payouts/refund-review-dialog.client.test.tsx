// @vitest-environment jsdom
import { pinClock } from "@/test/pin-clock";
import { adjustment, notStatedAdjustment, review } from "@/test/refund-review-fixtures";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { loadPayoutRefundReview, reviewPayoutRefund, refresh, toastSuccess, toastError } =
  vi.hoisted(() => ({
    loadPayoutRefundReview: vi.fn(),
    reviewPayoutRefund: vi.fn(),
    refresh: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
  }));

vi.mock("@/server/application/admin-operations-actions.server", () => ({
  loadPayoutRefundReview,
  reviewPayoutRefund,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
  usePathname: () => "/payouts",
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: toastSuccess, error: toastError, warning: vi.fn() }),
  Toaster: () => null,
}));

const { RefundReviewDialog } = await import("./refund-review-dialog.client");

const PAYOUT = "0f8b2c4e-1111-4222-8333-444455556666";
const ADJUSTMENT = "a1000000-1111-4222-8333-444455556666";
const RESULT = {
  payoutId: PAYOUT,
  status: "pending_refund_period",
  refundedPence: 6_000,
  netPence: 34_000,
  cancelled: false,
  owedBack: false,
  held: false,
};

const onOpenChange = vi.fn();

function show(data: ReturnType<typeof review> = review(), canReview = true) {
  loadPayoutRefundReview.mockResolvedValue({ status: "ok", data });
  render(
    <StaffTooltipProvider>
      <RefundReviewDialog
        payoutId={PAYOUT}
        open
        onOpenChange={onOpenChange}
        canReview={canReview}
      />
    </StaffTooltipProvider>,
  );
}

const dialog = () => screen.findByRole("dialog", { name: "Review refund and release payout" });
const item = (within_: HTMLElement) =>
  within(within_).getByLabelText("Item, off the artist's payout");
const delivery = (within_: HTMLElement) => within(within_).getByLabelText("Delivery, paid by LAX");
const goodwill = (within_: HTMLElement) => within(within_).getByLabelText("Goodwill, paid by LAX");
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const confirm = (within_: HTMLElement, name: string | RegExp) =>
  within(within_).getByRole("button", { name });

beforeEach(() => {
  for (const mock of [
    loadPayoutRefundReview,
    reviewPayoutRefund,
    refresh,
    toastSuccess,
    toastError,
    onOpenChange,
  ]) {
    mock.mockReset();
  }
  reviewPayoutRefund.mockResolvedValue({ ok: true, data: RESULT });
});

pinClock();

describe("loading the payout", () => {
  it("shows a skeleton with the confirm button disabled while the payout loads", async () => {
    loadPayoutRefundReview.mockReturnValue(new Promise(() => undefined));
    render(
      <StaffTooltipProvider>
        <RefundReviewDialog payoutId={PAYOUT} open onOpenChange={onOpenChange} canReview />
      </StaffTooltipProvider>,
    );
    const open = await dialog();
    expect(within(open).getByRole("status", { name: "Loading the payout" })).toBeInTheDocument();
    expect(confirm(open, /Confirm and release/)).toBeDisabled();
  });

  it("says it did not load and tries again on request", async () => {
    loadPayoutRefundReview.mockResolvedValueOnce({ status: "failed" });
    render(
      <StaffTooltipProvider>
        <RefundReviewDialog payoutId={PAYOUT} open onOpenChange={onOpenChange} canReview />
      </StaffTooltipProvider>,
    );
    const open = await dialog();
    expect(await within(open).findByText("The payout didn't load. Try again.")).toBeInTheDocument();
    loadPayoutRefundReview.mockResolvedValueOnce({ status: "ok", data: review() });
    fireEvent.click(within(open).getByRole("button", { name: "Try again" }));
    expect(await within(open).findByText("Mira Hale")).toBeInTheDocument();
    expect(loadPayoutRefundReview).toHaveBeenCalledTimes(2);
  });
});

describe("confirming the proposed split", () => {
  it("shows the payout, the refund and the proposed split, with no reason field", async () => {
    show();
    const open = await dialog();
    expect(await within(open).findByText("Mira Hale")).toBeInTheDocument();
    expect(within(open).getByText("LAX-S-10432")).toBeInTheDocument();
    expect(within(open).getByText("Harbour Print · 12/50")).toBeInTheDocument();
    expect(
      within(open).getByText("Refund of £60.00 · Damaged in transit · refunded Mon 14 Dec"),
    ).toBeInTheDocument();
    expect(item(open)).toHaveValue("60.00");
    expect(delivery(open)).toHaveValue("0.00");
    expect(goodwill(open)).toHaveValue("0.00");
    expect(within(open).getByText("Adds up to £60.00 of £60.00")).toBeInTheDocument();
    expect(within(open).queryByLabelText("Reason for the change")).not.toBeInTheDocument();
    expect(within(open).getByText("Mira Hale will be paid £340.00")).toBeInTheDocument();
    expect(
      within(open).getByText("Sale £400.00 − LAX fees £0.00 − refunded £60.00"),
    ).toBeInTheDocument();
    expect(
      within(open).getByText("Due Fri 18 Dec once the refund period ends"),
    ).toBeInTheDocument();
  });

  it("sends the versions it showed with one idempotency key, then says the payout was released", async () => {
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    fireEvent.click(confirm(open, "Confirm and release £340.00"));

    await waitFor(() => expect(reviewPayoutRefund).toHaveBeenCalledTimes(1));
    expect(reviewPayoutRefund).toHaveBeenCalledWith({
      payoutId: PAYOUT,
      body: {
        payoutVersion: 3,
        adjustments: [
          {
            adjustmentId: ADJUSTMENT,
            version: 2,
            artistPence: 6_000,
            deliveryPence: 0,
            goodwillPence: 0,
          },
        ],
      },
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(toastSuccess).toHaveBeenCalledWith(
      "Refund reviewed. Payout of £340.00 to Mira Hale released",
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("says another refund holds the payout when one is still in progress", async () => {
    reviewPayoutRefund.mockResolvedValue({ ok: true, data: { ...RESULT, held: true } });
    show(
      review({
        adjustments: [
          adjustment(),
          adjustment({
            adjustmentId: "a2000000-1111-4222-8333-444455556666",
            status: "waiting_for_refund",
          }),
        ],
      }),
    );
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    fireEvent.click(confirm(open, "Confirm review"));
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        "Refund reviewed. Payout to Mira Hale is still on hold for another refund",
      ),
    );
  });

  it("says the dispute holds the payout, not another refund", async () => {
    reviewPayoutRefund.mockResolvedValue({ ok: true, data: { ...RESULT, held: true } });
    show(review({ disputeOpen: true }));
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    fireEvent.click(confirm(open, "Confirm review"));
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        "Refund reviewed. Your review is saved, but the payout to Mira Hale stays on hold until the dispute is won or withdrawn",
      ),
    );
  });

  it("says when the payout becomes due when delivery holds it", async () => {
    reviewPayoutRefund.mockResolvedValue({ ok: true, data: { ...RESULT, held: true } });
    show(review({ possessionRecorded: false }));
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    fireEvent.click(confirm(open, /Confirm and release/));
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        "Refund reviewed. Payout to Mira Hale becomes due 14 days after delivery",
      ),
    );
  });

  it("tells the caller the review was saved, before it closes", async () => {
    const onReviewed = vi.fn();
    loadPayoutRefundReview.mockResolvedValue({ status: "ok", data: review() });
    render(
      <StaffTooltipProvider>
        <RefundReviewDialog
          payoutId={PAYOUT}
          open
          onOpenChange={onOpenChange}
          onReviewed={onReviewed}
          canReview
        />
      </StaffTooltipProvider>,
    );
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    fireEvent.click(confirm(open, /Confirm and release/));
    await waitFor(() => expect(onReviewed).toHaveBeenCalledTimes(1));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("changing the split", () => {
  it("asks for a reason, with a Reset to default, once a figure differs", async () => {
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    type(item(open), "40");
    type(goodwill(open), "20");
    expect(within(open).getByText("Adds up to £60.00 of £60.00")).toBeInTheDocument();
    expect(within(open).getByLabelText("Reason for the change")).toBeInTheDocument();
    expect(within(open).getByText("Mira Hale will be paid £360.00")).toBeInTheDocument();

    fireEvent.click(within(open).getByRole("button", { name: "Reset to default" }));
    expect(item(open)).toHaveValue("60.00");
    expect(within(open).queryByLabelText("Reason for the change")).not.toBeInTheDocument();
  });

  it("will not send a changed split without a reason", async () => {
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    type(item(open), "40");
    type(goodwill(open), "20");
    fireEvent.click(confirm(open, /Confirm and release/));

    // One problem: it shows on its field alone, with no summary, and focus goes to that field.
    expect(await within(open).findAllByText("Say why you changed the split.")).toHaveLength(1);
    expect(
      within(open).queryByRole("alert", { name: /There is a problem/ }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(within(open).getByLabelText("Reason for the change")).toHaveFocus());
    expect(within(open).getByLabelText("Reason for the change")).toBeInvalid();
    expect(reviewPayoutRefund).not.toHaveBeenCalled();
  });

  it("sends the figures and the reason once it is given", async () => {
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    type(item(open), "40");
    type(goodwill(open), "20");
    const reason = within(open).getByLabelText("Reason for the change");
    expect(reason).toHaveAttribute("maxlength", "500");
    type(reason, " Artist agreed to share the cost ");
    fireEvent.click(confirm(open, "Confirm and release £360.00"));

    await waitFor(() => expect(reviewPayoutRefund).toHaveBeenCalledTimes(1));
    expect(reviewPayoutRefund.mock.calls[0]?.[0].body).toEqual({
      payoutVersion: 3,
      adjustments: [
        {
          adjustmentId: ADJUSTMENT,
          version: 2,
          artistPence: 4_000,
          deliveryPence: 0,
          goodwillPence: 2_000,
        },
      ],
      note: "Artist agreed to share the cost",
    });
  });
});

describe("validation", () => {
  it("says the three parts must add up, in a summary and on the block, and sends nothing", async () => {
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    type(item(open), "50");
    fireEvent.click(confirm(open, /Confirm and release/));

    // Two problems (the parts, and no reason): a summary at the top and each on its field.
    const summary = await within(open).findByRole("alert", { name: /There is a problem/ });
    expect(within(summary).getByText("The three parts must add up to £60.00.")).toBeInTheDocument();
    expect(within(summary).getByText("Say why you changed the split.")).toBeInTheDocument();
    expect(within(open).getAllByText("The three parts must add up to £60.00.").length).toBe(2);
    expect(item(open)).toBeInvalid();
    expect(within(open).getByText("Adds up to £50.00 of £60.00")).toBeInTheDocument();
    expect(reviewPayoutRefund).not.toHaveBeenCalled();
    await waitFor(() => expect(summary).toHaveFocus());
  });

  it("says a lone problem on its field only, and moves focus there", async () => {
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    type(item(open), "50");
    type(within(open).getByLabelText("Reason for the change"), "Shared");
    fireEvent.click(confirm(open, /Confirm and release/));

    expect(await within(open).findAllByText("The three parts must add up to £60.00.")).toHaveLength(
      1,
    );
    expect(
      within(open).queryByRole("alert", { name: /There is a problem/ }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(item(open)).toHaveFocus());
    expect(item(open)).toHaveAccessibleDescription(/The three parts must add up/);
    expect(reviewPayoutRefund).not.toHaveBeenCalled();
  });

  it("says the item part can't be more than what is left of the sale price, on the item field", async () => {
    show(review({ artistRoomPence: 5_000 }));
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    fireEvent.click(confirm(open, /Confirm and/));
    expect(
      await within(open).findAllByText(
        "The item part can't be more than £50.00, what is left of the sale price.",
      ),
    ).toHaveLength(1);
    expect(item(open)).toBeInvalid();
    await waitFor(() => expect(item(open)).toHaveFocus());
    expect(reviewPayoutRefund).not.toHaveBeenCalled();
  });

  it("moves to the field when a summary line is pressed", async () => {
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    type(item(open), "50");
    fireEvent.click(confirm(open, /Confirm and release/));
    const summary = await within(open).findByRole("alert", { name: /There is a problem/ });
    fireEvent.click(
      within(summary).getByRole("link", { name: "The three parts must add up to £60.00." }),
    );
    expect(item(open)).toHaveFocus();
  });
});

describe("a refund whose purpose was never stated", () => {
  it("starts empty with its hint, and waits until the parts add up", async () => {
    show(review({ adjustments: [notStatedAdjustment] }));
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    expect(
      within(open).getByText(
        "This refund was made outside LAX Admin, so what it was for wasn't recorded. Check the reason in Stripe, then split it.",
      ),
    ).toBeInTheDocument();
    expect(item(open)).toHaveValue("");
    // Disabled, and it says why: there is no amount to name until the parts add up.
    expect(confirm(open, "Confirm and release")).toHaveAttribute("aria-disabled", "true");
    expect(within(open).queryByLabelText("Reason for the change")).not.toBeInTheDocument();
    expect(
      within(open).getByText("Add up the three parts to see what Mira Hale will be paid"),
    ).toBeInTheDocument();

    type(item(open), "40");
    type(delivery(open), "0");
    type(goodwill(open), "20");
    expect(confirm(open, "Confirm and release £360.00")).toBeEnabled();
  });
});

describe("other things on the order", () => {
  it("warns of another refund still in progress, and offers Confirm review", async () => {
    show(
      review({
        adjustments: [
          adjustment(),
          adjustment({
            adjustmentId: "a3000000-1111-4222-8333-444455556666",
            status: "waiting_for_refund",
            refundPence: 2_000,
            sharePence: 2_000,
          }),
        ],
      }),
    );
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    expect(
      within(open).getByText(
        "Another refund on this order, £20.00, is still in progress. You can review this one now; the payout stays on hold until the other one goes through.",
      ),
    ).toBeInTheDocument();
    expect(confirm(open, "Confirm review")).toBeEnabled();
  });

  it("warns of an open dispute, and offers Confirm review", async () => {
    show(review({ disputeOpen: true, holds: ["Refund review", "Dispute"] }));
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    expect(
      within(open).getByText(
        "This order has an open dispute. Your review is saved, but the payout stays on hold until the dispute is won or withdrawn.",
      ),
    ).toBeInTheDocument();
    expect(confirm(open, "Confirm review")).toBeInTheDocument();
  });

  it("says what a payout already paid owes back", async () => {
    show(review({ status: "paid", paidAt: "2026-12-11T10:00:00.000Z", holds: [] }));
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    expect(
      within(open).getByText("Already paid £400.00 on Fri 11 Dec. Mira Hale owes back £60.00"),
    ).toBeInTheDocument();
    expect(confirm(open, "Confirm review")).toBeInTheDocument();
  });
});

describe("when the figures changed under the reviewer", () => {
  it("says so, reloads the figures and saves nothing", async () => {
    reviewPayoutRefund.mockResolvedValue({
      ok: false,
      kind: "conflict",
      code: SHOP_API_ERROR_CODES.FIGURES_CHANGED,
      message: "This payout changed while you were reviewing it",
    });
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    type(item(open), "40");
    type(goodwill(open), "20");
    type(within(open).getByLabelText("Reason for the change"), "Shared");
    loadPayoutRefundReview.mockResolvedValue({
      status: "ok",
      data: review({ payoutVersion: 4, adjustments: [adjustment({ version: 3 })] }),
    });
    fireEvent.click(confirm(open, /Confirm and release/));

    expect(
      await within(open).findByText(
        "This payout changed while you were reviewing it: a refund was added or reviewed by someone else. Check the figures again.",
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(loadPayoutRefundReview).toHaveBeenCalledTimes(2));
    // What was typed survives; only the versions and figures refresh.
    expect(item(open)).toHaveValue("40");
    expect(goodwill(open)).toHaveValue("20");
    expect(within(open).getByLabelText("Reason for the change")).toHaveValue("Shared");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(reviewPayoutRefund).toHaveBeenCalledTimes(1);

    // The next confirm sends the typed figures against the new versions.
    reviewPayoutRefund.mockResolvedValue({ ok: true, data: RESULT });
    fireEvent.click(confirm(open, /Confirm and release/));
    await waitFor(() => expect(reviewPayoutRefund).toHaveBeenCalledTimes(2));
    expect(reviewPayoutRefund.mock.calls[1]?.[0].body).toEqual({
      payoutVersion: 4,
      adjustments: [
        {
          adjustmentId: ADJUSTMENT,
          version: 3,
          artistPence: 4_000,
          deliveryPence: 0,
          goodwillPence: 2_000,
        },
      ],
      note: "Shared",
    });
  });

  it("starts a refund again when its amount changed under the reviewer", async () => {
    reviewPayoutRefund.mockResolvedValue({
      ok: false,
      kind: "conflict",
      code: SHOP_API_ERROR_CODES.FIGURES_CHANGED,
      message: "changed",
    });
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    type(item(open), "40");
    type(goodwill(open), "20");
    type(within(open).getByLabelText("Reason for the change"), "Shared");
    loadPayoutRefundReview.mockResolvedValue({
      status: "ok",
      data: review({
        payoutVersion: 4,
        adjustments: [
          adjustment({
            version: 3,
            refundPence: 5_000,
            sharePence: 5_000,
            defaultSplit: { artistPence: 5_000, deliveryPence: 0, goodwillPence: 0 },
          }),
        ],
      }),
    });
    fireEvent.click(confirm(open, /Confirm and release/));
    await waitFor(() => expect(item(open)).toHaveValue("50.00"));
    expect(goodwill(open)).toHaveValue("0.00");
  });

  it("sends the new versions on the next confirm", async () => {
    reviewPayoutRefund.mockResolvedValueOnce({
      ok: false,
      kind: "conflict",
      code: SHOP_API_ERROR_CODES.FIGURES_CHANGED,
      message: "changed",
    });
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    loadPayoutRefundReview.mockResolvedValue({
      status: "ok",
      data: review({ payoutVersion: 4, adjustments: [adjustment({ version: 3 })] }),
    });
    fireEvent.click(confirm(open, /Confirm and release/));
    await waitFor(() => expect(loadPayoutRefundReview).toHaveBeenCalledTimes(2));
    await within(open).findByText(/This payout changed while you were reviewing it/);
    await waitFor(() => expect(confirm(open, /Confirm and release/)).toBeEnabled());
    fireEvent.click(confirm(open, /Confirm and release/));
    await waitFor(() => expect(reviewPayoutRefund).toHaveBeenCalledTimes(2));
    expect(reviewPayoutRefund.mock.calls[1]?.[0].body).toMatchObject({
      payoutVersion: 4,
      adjustments: [expect.objectContaining({ version: 3 })],
    });
  });
});

describe("signing in again, permission and the network", () => {
  it("asks the person to confirm it is them when the API needs a recent sign-in", async () => {
    reviewPayoutRefund.mockResolvedValue({
      ok: false,
      kind: "step_up_required",
      message: "Recent authentication is required for this action",
    });
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    fireEvent.click(confirm(open, /Confirm and release/));
    const stepUp = await screen.findByRole("dialog", { name: "Confirm it’s you" });
    expect(stepUp).toHaveTextContent("To review this refund, sign in again.");
    expect(within(stepUp).getByRole("button", { name: "Sign in again" })).toBeInTheDocument();
  });

  describe("signing in again", () => {
    const KEY = `lax-admin:step-up-draft:payout-refund-review:${PAYOUT}`;
    const assign = vi.fn();

    beforeEach(() => {
      sessionStorage.clear();
      assign.mockReset();
      vi.stubGlobal("location", {
        ...window.location,
        search: "?view=refund_review",
        assign,
      });
    });
    afterEach(() => vi.unstubAllGlobals());

    async function leaveToSignIn() {
      reviewPayoutRefund.mockResolvedValue({
        ok: false,
        kind: "step_up_required",
        message: "Recent authentication is required for this action",
      });
      show();
      const open = await dialog();
      await within(open).findByText("Mira Hale");
      type(item(open), "40");
      type(goodwill(open), "20");
      type(within(open).getByLabelText("Reason for the change"), "Shared with LAX");
      fireEvent.click(confirm(open, /Confirm and release/));
      const stepUp = await screen.findByRole("dialog", { name: "Confirm it’s you" });
      fireEvent.click(within(stepUp).getByRole("button", { name: "Sign in again" }));
      return open;
    }

    it("keeps the split and the reason, and comes back to the payout with the dialog asked for", async () => {
      await leaveToSignIn();
      const kept = JSON.parse(sessionStorage.getItem(KEY) as string).draft;
      expect(kept.payoutId).toBe(PAYOUT);
      expect(kept.review.payoutVersion).toBe(3);
      expect(kept.draft.note).toBe("Shared with LAX");
      expect(kept.draft.splits[ADJUSTMENT]).toEqual({
        artistPence: 4_000,
        deliveryPence: 0,
        goodwillPence: 2_000,
      });
      expect(assign).toHaveBeenCalledTimes(1);
      const returnTo = decodeURIComponent(
        new URL(assign.mock.calls[0]?.[0], "https://x.test").searchParams.get("returnTo") ?? "",
      );
      expect(returnTo).toBe(`/payouts?view=refund_review&payout=${PAYOUT}&review=1`);
      // Only the one send that was refused: nothing goes by itself.
      expect(reviewPayoutRefund).toHaveBeenCalledTimes(1);
    });

    it("puts the typed split and reason back when the figures are the ones it was typed against", async () => {
      await leaveToSignIn();
      cleanup();
      reviewPayoutRefund.mockClear();
      show();
      const open = await dialog();
      await within(open).findByText("Mira Hale");
      await waitFor(() => expect(item(open)).toHaveValue("40.00"));
      expect(goodwill(open)).toHaveValue("20.00");
      expect(within(open).getByLabelText("Reason for the change")).toHaveValue("Shared with LAX");
      expect(within(open).queryByText(/changed while you were reviewing/)).not.toBeInTheDocument();
      expect(sessionStorage.getItem(KEY)).toBeNull();
      expect(reviewPayoutRefund).not.toHaveBeenCalled();
    });

    it("says the figures changed, and keeps only what still applies, when the versions moved", async () => {
      await leaveToSignIn();
      cleanup();
      show(
        review({
          payoutVersion: 4,
          adjustments: [
            adjustment({
              version: 3,
              refundPence: 5_000,
              sharePence: 5_000,
              defaultSplit: { artistPence: 5_000, deliveryPence: 0, goodwillPence: 0 },
            }),
          ],
        }),
      );
      const open = await dialog();
      expect(await within(open).findByText(/changed while you were reviewing/)).toBeInTheDocument();
      await waitFor(() => expect(item(open)).toHaveValue("50.00"));
      expect(goodwill(open)).toHaveValue("0.00");
      expect(reviewPayoutRefund).toHaveBeenCalledTimes(1);
    });

    it("ignores a draft kept for another payout", async () => {
      await leaveToSignIn();
      cleanup();
      const other = "0f8b2c4e-9999-4222-8333-444455556666";
      sessionStorage.setItem(
        `lax-admin:step-up-draft:payout-refund-review:${other}`,
        sessionStorage.getItem(KEY) as string,
      );
      sessionStorage.removeItem(KEY);
      show();
      const open = await dialog();
      await within(open).findByText("Mira Hale");
      expect(item(open)).toHaveValue("60.00");
      expect(within(open).queryByLabelText("Reason for the change")).not.toBeInTheDocument();
    });

    it("forgets the kept draft when the dialog is cancelled", async () => {
      const open = await leaveToSignIn();
      expect(sessionStorage.getItem(KEY)).not.toBeNull();
      const stepUp = screen.queryByRole("dialog", { name: "Confirm it’s you" });
      if (stepUp) fireEvent.keyDown(stepUp, { key: "Escape" });
      fireEvent.click(within(open).getByRole("button", { name: "Cancel" }));
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(sessionStorage.getItem(KEY)).toBeNull();
    });

    it("forgets the kept draft once the review is saved", async () => {
      await leaveToSignIn();
      cleanup();
      show();
      const open = await dialog();
      await waitFor(() => expect(item(open)).toHaveValue("40.00"));
      sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), draft: { stale: true } }));
      reviewPayoutRefund.mockResolvedValue({ ok: true, data: RESULT });
      fireEvent.click(confirm(open, /Confirm and release/));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(sessionStorage.getItem(KEY)).toBeNull();
    });
  });

  it("says the role can't review when the server refuses it", async () => {
    reviewPayoutRefund.mockResolvedValue({ ok: false, kind: "forbidden" });
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    fireEvent.click(confirm(open, /Confirm and release/));
    expect(
      await within(open).findByText(
        "Your role can't review refunds. Finance or an Administrator can.",
      ),
    ).toBeInTheDocument();
  });

  it("offers Retry on a network error, with the same idempotency key", async () => {
    reviewPayoutRefund.mockResolvedValueOnce({
      ok: false,
      kind: "failed",
      message: "Action failed. Try again.",
    });
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    fireEvent.click(confirm(open, /Confirm and release/));

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    const [message, options] = toastError.mock.calls[0] ?? [];
    expect(message).toBe("Action failed. Try again.");
    options.action.onClick();
    await waitFor(() => expect(reviewPayoutRefund).toHaveBeenCalledTimes(2));
    const keys = reviewPayoutRefund.mock.calls.map(([input]) => input.idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
  });
});

describe("a dropped connection", () => {
  it("offers Retry when the action itself rejects, with the same idempotency key", async () => {
    reviewPayoutRefund.mockRejectedValueOnce(new Error("fetch failed"));
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    fireEvent.click(confirm(open, /Confirm and release/));

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    const [message, options] = toastError.mock.calls[0] ?? [];
    expect(message).toBe("Action failed. Try again.");
    expect(onOpenChange).not.toHaveBeenCalled();
    options.action.onClick();
    await waitFor(() => expect(reviewPayoutRefund).toHaveBeenCalledTimes(2));
    const keys = reviewPayoutRefund.mock.calls.map(([input]) => input.idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});

describe("keyboard and screen reader access", () => {
  it("names each refund's figures as a group, and describes them with the running total", async () => {
    const second = "a2000000-1111-4222-8333-444455556666";
    show(
      review({
        adjustments: [
          adjustment(),
          adjustment({
            adjustmentId: second,
            refundPence: 2_000,
            sharePence: 2_000,
            defaultSplit: { artistPence: 2_000, deliveryPence: 0, goodwillPence: 0 },
          }),
        ],
      }),
    );
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    const groups = within(open).getAllByRole("group");
    expect(groups.map((group) => group.getAttribute("aria-labelledby"))).toHaveLength(2);
    const first = within(open).getByRole("group", { name: /Refund of £60\.00/ });
    expect(item(first)).toHaveAccessibleDescription("Adds up to £60.00 of £60.00 (matches)");
    const other = within(open).getByRole("group", { name: /Refund of £20\.00/ });
    expect(item(other)).toHaveValue("20.00");
    type(item(other), "5");
    expect(item(other)).toHaveAccessibleDescription("Adds up to £5.00 of £20.00 (does not match)");
  });

  it("keeps focus in the form when Reset to default takes the reason field away", async () => {
    show();
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    type(item(open), "40");
    type(goodwill(open), "20");
    fireEvent.click(within(open).getByRole("button", { name: "Reset to default" }));
    await waitFor(() => expect(item(open)).toHaveFocus());
  });

  it("does not close and reopen as the payout loads, so focus is not lost", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    loadPayoutRefundReview.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    render(
      <StaffTooltipProvider>
        <RefundReviewDialog payoutId={PAYOUT} open onOpenChange={onOpenChange} canReview />
      </StaffTooltipProvider>,
    );
    const open = await dialog();
    resolve({ status: "ok", data: review() });
    await within(open).findByText("Mira Hale");
    expect(open).toBeInTheDocument();
    expect(document.body).toContainElement(open);
  });
});

describe("looking without reviewing", () => {
  it("shows a read-only role the same facts with no inputs and no confirm button", async () => {
    show(review(), false);
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    expect(within(open).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(open).queryByRole("button", { name: /Confirm/ })).not.toBeInTheDocument();
    expect(within(open).getByText("Needs review")).toBeInTheDocument();
    expect(
      within(open).getByText("Your role can't review refunds. Finance or an Administrator can."),
    ).toBeInTheDocument();
    expect(within(open).getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("shows what was reviewed, by whom and why, once nothing waits", async () => {
    show(
      review({
        holds: [],
        adjustments: [
          adjustment({
            status: "reviewed",
            split: { artistPence: 4_000, deliveryPence: 0, goodwillPence: 2_000 },
            reviewedByName: "R. Patel",
            reviewedAt: "2026-12-15T09:00:00.000Z",
            note: "Artist agreed to share the cost",
          }),
        ],
      }),
    );
    // A reviewer who opens a payout with nothing left to review moves to the read-only dialog.
    await screen.findByText("Mira Hale");
    const open = await dialog();
    await within(open).findByText("Mira Hale");
    expect(within(open).getByText("Reviewed by R. Patel, Tue 15 Dec")).toBeInTheDocument();
    expect(within(open).getByText("Artist agreed to share the cost")).toBeInTheDocument();
    expect(within(open).getByText("£40.00")).toBeInTheDocument();
    expect(within(open).queryByRole("button", { name: /Confirm/ })).not.toBeInTheDocument();
  });
});
