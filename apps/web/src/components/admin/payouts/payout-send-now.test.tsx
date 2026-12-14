import type { SendNowPreview } from "@/lib/admin/finance/payout-send-now";
import type { PayoutsStaffRow } from "@/lib/admin/finance/payouts-staff-list.vm";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PayoutQuickView } from "./payout-quick-view";
import { usePayoutSendNow } from "./payout-send-now";

const refresh = vi.fn();
const sendAction = vi.fn();
const notifySuccess = vi.fn();

vi.mock("next/link", async () => (await import("@/test/row-link")).nextLinkMock());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/actions/admin/admin-payouts", () => ({
  adminSendPayoutNowResultAction: (...args: unknown[]) => sendAction(...args),
}));
vi.mock("@/lib/ui/notify", () => ({
  notify: { success: (title: string) => notifySuccess(title), error: vi.fn() },
}));
vi.mock("@/lib/auth/step-up/use-step-up-coordinator", () => ({
  redirectToHostedReauth: vi.fn(),
  recentReauthAttempt: () => false,
}));

const payout: PayoutsStaffRow = {
  id: "payout_1",
  reference: "PO-2026-PAYOUT1",
  legalEntityId: "entity_1",
  seller: "Marchmont Watches Ltd",
  period: "1 Oct 2026 – 31 Oct 2026",
  hammer: "",
  oldRule: true,
  periodStart: "2026-10-01T00:00:00.000Z",
  gross: "£500.00",
  platformFee: "£20.00",
  stripeFee: "£0.00",
  net: "£480.00",
  netPence: 48_000,
  status: "scheduled",
  statusPresentation: { label: "Scheduled", tone: "info" },
  stripeTransferId: null,
  failureReason: null,
  statementError: null,
  paidAt: null,
  createdAt: "2026-11-01T00:00:00.000Z",
  canMarkPaid: true,
  canAdjust: true,
  canReverse: false,
  needsAttention: false,
  needsAttentionSince: null,
  waitingOnStripe: false,
  stalled: false,
  canRetryTransfer: false,
  retryAmount: "£480.00",
  canResolveBlocked: false,
};

const OPEN: SendNowPreview = {
  eligible: true,
  netAmount: "480.00",
  currency: "GBP",
  destination: "Stripe account ending 4821",
  transfers: 3,
};

const closed = (code: string, message: string): SendNowPreview => ({
  eligible: false,
  code,
  message,
});

function Harness({
  row = payout,
  canProcess = true,
  load,
}: {
  row?: PayoutsStaffRow;
  canProcess?: boolean;
  load: (id: string) => Promise<SendNowPreview | null>;
}) {
  const sendNow = usePayoutSendNow();
  return (
    <StaffTooltipProvider>
      <PayoutQuickView
        row={row}
        canProcess={canProcess}
        canReverse={false}
        onOpenChange={() => {}}
        onMarkPaid={() => {}}
        onAdjust={() => {}}
        onRetryTransfer={() => {}}
        onAdoptBlocked={() => {}}
        onReleaseBlocked={() => {}}
        onReverse={() => {}}
        loadSendNow={load}
        onSendNow={sendNow.open}
      />
      {sendNow.dialog}
    </StaffTooltipProvider>
  );
}

const panelButton = (name: string) =>
  within(screen.getAllByRole("dialog")[0] as HTMLElement).getByRole("button", { name });

const sendButton = () => screen.getByRole("button", { name: "Send now" });

async function openDialog(load = vi.fn().mockResolvedValue(OPEN)) {
  render(<Harness load={load} />);
  await screen.findByRole("button", { name: "Send now" });
  await waitFor(() => expect(sendButton()).not.toHaveAttribute("aria-disabled"));
  fireEvent.click(sendButton());
  return load;
}

describe("Send now on a scheduled payout's panel", () => {
  beforeEach(() => {
    for (const fn of [refresh, sendAction, notifySuccess]) fn.mockReset();
  });

  it("is open for a payout the API says can be sent, and Mark paid steps back", async () => {
    render(<Harness load={vi.fn().mockResolvedValue(OPEN)} />);

    await screen.findByRole("button", { name: "Send now" });
    await waitFor(() => expect(sendButton()).not.toHaveAttribute("aria-disabled"));
    expect(screen.queryByText("Send now isn't available")).toBeNull();
    expect(panelButton("Mark £480.00 paid")).toBeEnabled();
  });

  it("says it is checking while the answer loads, and cannot be pressed", async () => {
    render(<Harness load={() => new Promise(() => {})} />);

    const send = await screen.findByRole("button", { name: "Send now" });
    expect(send).toHaveAttribute("aria-disabled", "true");
    act(() => send.focus());
    expect(
      (await screen.findAllByText("Checking whether this payout can be sent…")).length,
    ).toBeGreaterThan(0);
  });

  it.each([
    [
      "several sales",
      "Send now pays one sale at a time. This payout has 3 sales. Pay it by bank transfer, then use Mark paid with the bank reference so it can't be paid again.",
    ],
    [
      "the four-eyes threshold",
      "Payouts at or above £10,000.00 need a second person. Pay it by bank transfer, then use Mark paid with the bank reference so it can't be paid again.",
    ],
    [
      "a buyer who paid outside Stripe",
      "Buyer paid outside Stripe — pay this seller by bank transfer",
    ],
    [
      "an adjustment waiting for approval",
      "Adjustment of £250.00 needs a second person to approve. Pay it by bank transfer, then use Mark paid with the bank reference so it can't be paid again.",
    ],
    [
      "unfinished Stripe set-up",
      "The seller's Stripe set-up isn't finished, so they can't receive a transfer yet.",
    ],
  ])("is closed for %s, with the reason in words and on the button", async (_name, message) => {
    render(<Harness load={vi.fn().mockResolvedValue(closed("closed", message))} />);

    const notice = await screen.findByText("Send now isn't available");
    expect(within(notice.parentElement as HTMLElement).getByText(message)).toBeVisible();
    const send = sendButton();
    expect(send).toHaveAttribute("aria-disabled", "true");
    // The button shows it on focus, and the notice says it in words for a phone, where nothing hovers.
    act(() => send.focus());
    expect((await screen.findAllByText(message)).length).toBeGreaterThanOrEqual(2);
    fireEvent.click(send);
    expect(screen.queryByRole("heading", { name: /with Stripe\?/ })).toBeNull();
    // With Send now closed, paying by hand is the main step.
    expect(panelButton("Mark £480.00 paid")).toBeEnabled();
  });

  it("says so when the check could not be made", async () => {
    render(<Harness load={vi.fn().mockResolvedValue(null)} />);

    expect(await screen.findByText("Send now isn't available")).toBeVisible();
    expect(screen.getByRole("button", { name: "Send now" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("is not offered, and nothing is checked, for a role that cannot process payouts", () => {
    const load = vi.fn();
    render(<Harness canProcess={false} load={load} />);

    expect(screen.queryByRole("button", { name: "Send now" })).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it.each(["in_transit", "paid", "failed", "transfer_blocked"] as const)(
    "is not offered, and nothing is checked, for a %s payout",
    (status) => {
      const load = vi.fn();
      render(<Harness row={{ ...payout, status }} load={load} />);

      expect(screen.queryByRole("button", { name: "Send now" })).toBeNull();
      expect(load).not.toHaveBeenCalled();
    },
  );

  it("asks again when the payout's net changes", async () => {
    const load = vi.fn().mockResolvedValue(OPEN);
    const { rerender } = render(<Harness load={load} />);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));

    rerender(<Harness load={load} row={{ ...payout, net: "£730.00" }} />);

    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });
});

describe("the Send now confirm dialog", () => {
  beforeEach(() => {
    for (const fn of [refresh, sendAction, notifySuccess]) fn.mockReset();
  });

  it("names the amount, seller, method and destination, as the pay dialog is drawn", async () => {
    await openDialog();

    const dialog = await screen.findByRole("dialog", {
      name: "Pay £480.00 to Marchmont Watches Ltd with Stripe?",
    });
    const facts = within(dialog);
    expect(facts.getByText("Seller")).toBeVisible();
    expect(facts.getByText("Amount")).toBeVisible();
    expect(facts.getByText("£480.00")).toBeVisible();
    expect(facts.getByText("3 transfers, each from its buyer's payment")).toBeVisible();
    expect(facts.getByText("Stripe account ending 4821")).toBeVisible();
    expect(
      facts.getByText("Money that has left can only come back by reversing a transfer."),
    ).toBeVisible();
    expect(facts.getByLabelText(/Note/)).toBeVisible();
    expect(facts.getByText("Optional")).toBeVisible();
    expect(facts.getByRole("button", { name: "Pay £480.00" })).toBeEnabled();
    expect(facts.getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(sendAction).not.toHaveBeenCalled();
  });

  it("puts the reversal warning below the facts and above the note, as drawn", async () => {
    await openDialog();
    const dialog = await screen.findByRole("dialog", { name: /with Stripe\?/ });

    const facts = within(dialog).getByText("Stripe account ending 4821");
    const warning = within(dialog).getByText(
      "Money that has left can only come back by reversing a transfer.",
    );
    const note = within(dialog).getByLabelText(/Note/);
    expect(facts.compareDocumentPosition(warning) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(warning.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows, and sends, the amount read now when it differs from the list, and says what changed", async () => {
    sendAction.mockResolvedValue({ ok: true });
    const load = vi.fn().mockResolvedValue({ ...OPEN, netAmount: "730.00" });
    render(<Harness load={load} />);
    await screen.findByRole("button", { name: "Send now" });
    await waitFor(() => expect(sendButton()).not.toHaveAttribute("aria-disabled"));
    fireEvent.click(sendButton());

    const dialog = await screen.findByRole("dialog", {
      name: "Pay £730.00 to Marchmont Watches Ltd with Stripe?",
    });
    expect(within(dialog).getByText("The figures changed while you were looking")).toBeVisible();
    expect(
      within(dialog).getByText(/This payout was £480.00 in the list and is £730.00 now/),
    ).toBeVisible();
    expect(within(dialog).getAllByText("£730.00").length).toBeGreaterThan(0);
    expect(within(dialog).queryByText("£480.00", { selector: "dd, span" })).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Pay £730.00" }));

    await waitFor(() =>
      expect(sendAction).toHaveBeenCalledWith(
        "payout_1",
        expect.objectContaining({ expectedNetAmount: "730.00" }),
      ),
    );
    await waitFor(() =>
      expect(notifySuccess).toHaveBeenCalledWith(
        "Payout of £730.00 to Marchmont Watches Ltd is on its way",
      ),
    );
  });

  it("never carries the Stripe account id, only its last characters", async () => {
    await openDialog();

    const dialog = await screen.findByRole("dialog", { name: /with Stripe\?/ });
    expect(dialog.textContent).not.toMatch(/acct_/);
  });

  it("sends the confirmed net and the note, then says it is on its way", async () => {
    sendAction.mockResolvedValue({ ok: true });
    await openDialog();
    const dialog = await screen.findByRole("dialog", { name: /with Stripe\?/ });

    fireEvent.change(within(dialog).getByLabelText(/Note/), {
      target: { value: "Cleared with the seller today" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Pay £480.00" }));

    await waitFor(() =>
      expect(sendAction).toHaveBeenCalledWith("payout_1", {
        expectedNetAmount: "480.00",
        note: "Cleared with the seller today",
        idempotencyKey: expect.any(String),
      }),
    );
    await waitFor(() =>
      expect(notifySuccess).toHaveBeenCalledWith(
        "Payout of £480.00 to Marchmont Watches Ltd is on its way",
      ),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("takes no note", async () => {
    sendAction.mockResolvedValue({ ok: true });
    await openDialog();
    const dialog = await screen.findByRole("dialog", { name: /with Stripe\?/ });

    fireEvent.click(within(dialog).getByRole("button", { name: "Pay £480.00" }));

    await waitFor(() => expect(sendAction).toHaveBeenCalledOnce());
    expect(sendAction.mock.calls[0]?.[1]).toMatchObject({ note: "" });
  });

  it("makes one request per press, repeats one key within a dialog, and uses a fresh one each time it is opened", async () => {
    const refusal = {
      ok: false,
      error: "Stripe isn't connected on this site, so nothing was sent.",
      errorCode: "stripe_not_configured",
    };
    // The test decides when the first request finishes.
    let finishFirst: (value: unknown) => void = () => undefined;
    sendAction.mockReturnValueOnce(
      new Promise((resolve) => {
        finishFirst = resolve;
      }),
    );
    sendAction.mockResolvedValue(refusal);

    render(<Harness load={vi.fn().mockResolvedValue(OPEN)} />);
    await screen.findByRole("button", { name: "Send now" });
    await waitFor(() => expect(sendButton()).not.toHaveAttribute("aria-disabled"));
    // Held now: the panel is hidden behind the dialog, so it is not found by role afterwards.
    const send = sendButton();
    fireEvent.click(send);
    const dialog = await screen.findByRole("dialog", { name: /with Stripe\?/ });
    const pay = () => within(dialog).getByRole("button", { name: "Pay £480.00" });
    const settled = async () => {
      await within(dialog).findByText("The payout was not sent");
      await waitFor(() => expect(pay()).not.toHaveAttribute("aria-busy"));
    };
    const keyOf = (call: number) =>
      (sendAction.mock.calls[call]?.[1] as { idempotencyKey: string }).idempotencyKey;

    // A press while the first request is still running is ignored: one request, not two.
    fireEvent.click(pay());
    await waitFor(() => expect(sendAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(pay()).toHaveAttribute("aria-busy", "true"));
    fireEvent.click(pay());
    expect(sendAction).toHaveBeenCalledTimes(1);

    // Once it has finished and the button is ready again, pressing is the same request.
    finishFirst(refusal);
    await settled();
    fireEvent.click(pay());
    await waitFor(() => expect(sendAction).toHaveBeenCalledTimes(2));
    expect(keyOf(1)).toBe(keyOf(0));
    await settled();

    // Opening it again starts a new request: the old refusal is gone and the key is new.
    fireEvent.click(send);
    await waitFor(() => expect(within(dialog).queryByText("The payout was not sent")).toBeNull());
    fireEvent.click(pay());
    await waitFor(() => expect(sendAction).toHaveBeenCalledTimes(3));
    expect(keyOf(2)).not.toBe(keyOf(0));
  });

  it("keeps the dialog open with the refusal when nothing was sent, so the person can try again", async () => {
    sendAction.mockResolvedValue({
      ok: false,
      error: "Stripe isn't connected on this site, so nothing was sent.",
      errorCode: "stripe_not_configured",
    });
    await openDialog();
    const dialog = await screen.findByRole("dialog", { name: /with Stripe\?/ });

    fireEvent.click(within(dialog).getByRole("button", { name: "Pay £480.00" }));

    expect(await within(dialog).findByText("The payout was not sent")).toBeVisible();
    expect(
      within(dialog).getByText("Stripe isn't connected on this site, so nothing was sent."),
    ).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Pay £480.00" })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
    expect(notifySuccess).not.toHaveBeenCalled();
  });

  it("shows the payout as Stripe left it, and cannot be pressed again, when Stripe declines", async () => {
    sendAction.mockResolvedValue({
      ok: false,
      error: "Stripe declined the transfer. The reason is shown on the payout.",
      errorCode: "stripe_error",
    });
    await openDialog();
    const dialog = await screen.findByRole("dialog", { name: /with Stripe\?/ });

    fireEvent.click(within(dialog).getByRole("button", { name: "Pay £480.00" }));

    expect(await within(dialog).findByText("The payout was not sent")).toBeVisible();
    // Only the notice is left: no facts, no note, nothing to press but Close and the way on.
    expect(within(dialog).queryByRole("button", { name: "Pay £480.00" })).toBeNull();
    expect(within(dialog).queryByText("Stripe account ending 4821")).toBeNull();
    expect(within(dialog).queryByLabelText(/Note/)).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Open the payout" })).toBeEnabled();
    expect(within(dialog).getAllByRole("button", { name: "Close" }).length).toBeGreaterThan(0);
    expect(refresh).toHaveBeenCalled();
  });

  it("never says nothing was sent when Stripe could not confirm the transfer", async () => {
    sendAction.mockResolvedValue({
      ok: false,
      error:
        "We couldn't confirm the transfer with Stripe. Check it in Stripe, and don't pay this another way until it's settled.",
      errorCode: "outcome_unknown",
    });
    await openDialog();
    const dialog = await screen.findByRole("dialog", { name: /with Stripe\?/ });

    fireEvent.click(within(dialog).getByRole("button", { name: "Pay £480.00" }));

    expect(
      await within(dialog).findByText("Check the payout before doing anything else"),
    ).toBeVisible();
    expect(within(dialog).queryByText("The payout was not sent")).toBeNull();
    // Only the notice is left: no facts, no note, nothing to press but Close and the way on.
    expect(within(dialog).queryByRole("button", { name: "Pay £480.00" })).toBeNull();
    expect(within(dialog).queryByText("Stripe account ending 4821")).toBeNull();
    expect(within(dialog).queryByLabelText(/Note/)).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Open the payout" })).toBeEnabled();
    expect(within(dialog).getAllByRole("button", { name: "Close" }).length).toBeGreaterThan(0);
    expect(refresh).toHaveBeenCalled();
  });

  it("tells a person who was second who is paying it, and does not let them press again", async () => {
    sendAction.mockResolvedValue({
      ok: false,
      error: "Already being paid by Sam Reid.",
      errorCode: "already_in_flight",
    });
    await openDialog();
    const dialog = await screen.findByRole("dialog", { name: /with Stripe\?/ });

    fireEvent.click(within(dialog).getByRole("button", { name: "Pay £480.00" }));

    expect(await within(dialog).findByText("Already being paid by Sam Reid")).toBeVisible();
    expect(
      within(dialog).getByText(
        "Nothing was sent by you. Check the payout before doing anything else.",
      ),
    ).toBeVisible();
    // Only the notice is left: no facts, no note, nothing to press but Close and the way on.
    expect(within(dialog).queryByRole("button", { name: "Pay £480.00" })).toBeNull();
    expect(within(dialog).queryByText("Stripe account ending 4821")).toBeNull();
    expect(within(dialog).queryByLabelText(/Note/)).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Open the payout" })).toBeEnabled();
    expect(within(dialog).getAllByRole("button", { name: "Close" }).length).toBeGreaterThan(0);
    expect(refresh).toHaveBeenCalled();
  });

  it("asks for a fresh read of the total when the figures changed", async () => {
    sendAction.mockResolvedValue({
      ok: false,
      error: "The figures changed while you were looking. Check the new total and pay again.",
      errorCode: "figures_changed",
    });
    await openDialog();
    const dialog = await screen.findByRole("dialog", { name: /with Stripe\?/ });

    fireEvent.click(within(dialog).getByRole("button", { name: "Pay £480.00" }));

    expect(
      await within(dialog).findByText("The figures changed while you were looking"),
    ).toBeVisible();
    expect(within(dialog).getByText("Check the new total and pay again.")).toBeVisible();
    // Only the notice is left: no facts, no note, nothing to press but Close and the way on.
    expect(within(dialog).queryByRole("button", { name: "Pay £480.00" })).toBeNull();
    expect(within(dialog).queryByText("Stripe account ending 4821")).toBeNull();
    expect(within(dialog).queryByLabelText(/Note/)).toBeNull();
    expect(within(dialog).getByRole("button", { name: "See the new total" })).toBeEnabled();
    expect(within(dialog).getAllByRole("button", { name: "Close" }).length).toBeGreaterThan(0);
    expect(refresh).toHaveBeenCalled();
  });

  it("hands over to Confirm it's you when the sign-in has lapsed, and says nothing was sent", async () => {
    sendAction.mockResolvedValue({
      ok: false,
      error: "Recent sign-in required",
      errorCode: "step_up_required",
    });
    await openDialog();
    const dialog = await screen.findByRole("dialog", { name: /with Stripe\?/ });

    fireEvent.click(within(dialog).getByRole("button", { name: "Pay £480.00" }));

    expect(await screen.findByRole("heading", { name: "Confirm it’s you" })).toBeInTheDocument();
    expect(notifySuccess).not.toHaveBeenCalled();
  });
});
