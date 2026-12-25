import { LotBidDialog, type LotBidDialogProps } from "@/components/lot-page/bid/bid-dialog";
import { LotAnnouncerProvider } from "@/components/lot-page/lot-announcer";
import type { BidSubmission, BidSubmitOutcome } from "@/lib/lot-page/bid-dialog/bid-submitter";
import type { BidFailure } from "@auction/domain";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const money = (amount: string) => {
  const n = Number(amount);
  return `£${n.toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })}`;
};

/** A press, as a person would make it. */
function click(element: HTMLElement) {
  fireEvent.click(element);
}

type Submit = (submission: BidSubmission) => Promise<BidSubmitOutcome>;

function setup(
  submit: Submit = async () => ({ ok: true, bid: null }),
  over: Partial<LotBidDialogProps> = {},
) {
  const submitter = { submit: vi.fn(submit) };
  const onPlaced = vi.fn();
  const onOpenChange = vi.fn();
  const props: LotBidDialogProps = {
    open: true,
    session: 1,
    start: "next",
    modes: ["next", "maximum"],
    lot: {
      id: "lot-1",
      auctionType: "english",
      currentPrice: "7000.00",
      startingPrice: "4200.00",
      minBidIncrement: "250.00",
    },
    display: { lotNumber: 4, title: "Estuary, evening", artistName: "Anna Whitcombe" },
    terms: { kind: "flat", rate: "0.25" },
    agentLimitLeft: null,
    estimateHigh: "9000",
    accountName: null,
    scheduled: false,
    legalEntityId: "entity-1",
    submitter,
    format: { money },
    onOpenChange,
    onPlaced,
    registerHref: "/sales/modern",
    ...over,
  };
  const view = render(
    <LotAnnouncerProvider>
      <LotBidDialog {...props} />
    </LotAnnouncerProvider>,
  );
  return { submitter, onPlaced, onOpenChange, props, ...view };
}

const refused = (code: string, details: Record<string, string> = {}): BidFailure => ({
  kind: "refused",
  refusal: { code: code as never, details },
});

describe("LotBidDialog", () => {
  it("idle: opens on the next bid with the premium and the total, focus on the chosen option", async () => {
    setup();
    const dialog = screen.getByRole("dialog", { name: "Place a bid" });
    expect(
      within(dialog).getByText("Lot 4 · Estuary, evening · Anna Whitcombe"),
    ).toBeInTheDocument();
    const next = within(dialog).getByRole("radio", { name: "Bid £7,250" });
    expect(next).toBeChecked();
    await waitFor(() => expect(next).toHaveFocus());
    expect(within(dialog).getByText("Buyer's premium (25%)")).toBeInTheDocument();
    expect(within(dialog).getByText("£1,812.50")).toBeInTheDocument();
    expect(within(dialog).getByText("Total if you win")).toBeInTheDocument();
    expect(within(dialog).getByText("£9,062.50")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Confirm bid of £7,250" })).toBeEnabled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("choosing a maximum: offers the valid amounts and works the most the bidder would pay", async () => {
    setup();
    click(screen.getByRole("radio", { name: /set a maximum bid/i }));
    expect(screen.getByRole("dialog", { name: "Set a maximum bid" })).toBeInTheDocument();
    const select = screen.getByLabelText("Your maximum");
    fireEvent.change(select, { target: { value: "9000.00" } });
    expect(screen.getByText("Most you would pay")).toBeInTheDocument();
    expect(screen.getByText("Most you would pay").nextElementSibling).toHaveTextContent("£11,250");
    expect(screen.getByRole("button", { name: "Confirm maximum of £9,000" })).toBeEnabled();
  });

  it("confirming sends the next bid seen with a key, then reports it placed", async () => {
    const { submitter, onPlaced } = setup(async () => ({ ok: true, bid: null }));
    click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
    expect(submitter.submit).toHaveBeenCalledTimes(1);
    expect(submitter.submit.mock.calls[0]?.[0]).toMatchObject({
      lotId: "lot-1",
      mode: "next",
      amount: "7250.00",
      seenNextBid: "7250.00",
      scheduled: false,
    });
    expect(submitter.submit.mock.calls[0]?.[0].idempotencyKey).toBeTruthy();
    await waitFor(() =>
      expect(onPlaced).toHaveBeenCalledWith({ mode: "next", amount: "7250.00", bid: null }),
    );
  });

  it("placed: says the bid is in, on a button that fades in on the enter token and cannot be pressed", async () => {
    const { onPlaced, submitter } = setup(async () => ({ ok: true, bid: null }));
    click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
    const done = await screen.findByRole("button", { name: "Bid placed" });
    expect(onPlaced).toHaveBeenCalledTimes(1);
    expect(done).toBeDisabled();
    expect(done).not.toHaveAttribute("aria-busy");
    // The fade is CSS (lot-feedback.css) on this attribute: no timing in the class.
    expect(done).toHaveAttribute("data-bid-placed");
    expect(done.className).not.toMatch(/duration-|animate-/);
    click(done);
    expect(submitter.submit).toHaveBeenCalledTimes(1);
  });

  it("placed: a saved or set maximum says so, not that a bid was placed", async () => {
    setup(async () => ({ ok: true, bid: null }));
    click(screen.getByRole("radio", { name: /set a maximum bid/i }));
    fireEvent.change(screen.getByLabelText("Your maximum"), { target: { value: "9000.00" } });
    click(screen.getByRole("button", { name: "Confirm maximum of £9,000" }));
    expect(await screen.findByRole("button", { name: "Maximum set" })).toHaveAttribute(
      "data-bid-placed",
    );
  });

  it("submitting: says the bid is on its way and cannot be sent twice", async () => {
    let release: (outcome: BidSubmitOutcome) => void = () => undefined;
    const { submitter } = setup(
      () =>
        new Promise<BidSubmitOutcome>((resolve) => {
          release = resolve;
        }),
    );
    click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
    const busy = await screen.findByRole("button", { name: "Placing your bid…" });
    expect(busy).toHaveAttribute("aria-busy", "true");
    click(busy);
    expect(submitter.submit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    release({ ok: true, bid: null });
  });

  it("outbid while confirming: shows the new next bid, never raises it, asks again", async () => {
    const { submitter } = setup(async () => ({
      ok: false,
      failure: refused("outbid_during_confirm", { nextBidAmount: "7500.00" }),
    }));
    click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Someone bid £7,250 first")).toBeInTheDocument();
    expect(
      within(alert).getByText("The next bid is now £7,500. Confirm if you'd like to bid it."),
    ).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Confirm bid of £7,500" });
    expect(confirm).toHaveAttribute("aria-describedby", alert.parentElement?.id);
    expect(submitter.submit).toHaveBeenCalledTimes(1);
    click(confirm);
    expect(submitter.submit.mock.calls[1]?.[0]).toMatchObject({
      amount: "7500.00",
      seenNextBid: "7500.00",
    });
  });

  it("over the limit: says what is left and offers to ask an admin", async () => {
    setup(async () => ({
      ok: false,
      failure: refused("over_limit", { remaining: "5000.00" }),
    }));
    click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("This bid is over your limit")).toBeInTheDocument();
    expect(within(alert).getByText(/£5,000 left of your limit for this sale/)).toBeInTheDocument();
    expect(within(alert).getByRole("link", { name: "Ask an admin" })).toHaveAttribute(
      "href",
      "/organisations",
    );
    expect(screen.getByRole("button", { name: "Confirm bid of £7,250" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("over the limit: the account card and the notice agree on what is left", async () => {
    setup(async () => ({ ok: false, failure: refused("over_limit", { remaining: "5000.00" }) }), {
      accountName: "Northbank Gallery",
      agentLimitLeft: "18500.00",
    });
    click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
    await screen.findByRole("alert");
    const dialog = screen.getByRole("dialog");
    const figures = new Set((dialog.textContent ?? "").match(/£[\d,]+(?= left of your limit)/g));
    expect(figures).toEqual(new Set(["£5,000"]));
  });

  it("amount not valid: offers the nearest valid amount and uses it on request", async () => {
    setup(async () => ({
      ok: false,
      failure: refused("amount_invalid", { nearestValidAmount: "7250.00" }),
    }));
    click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("The nearest valid amount is £7,250.")).toBeInTheDocument();
    click(within(alert).getByRole("button", { name: "Use £7,250" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("registration required: sends the bidder to register", async () => {
    setup(async () => ({ ok: false, failure: refused("registration_required") }));
    click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("link", { name: "Register" })).toHaveAttribute(
      "href",
      "/sales/modern",
    );
  });

  it("registration pending: explains and leaves only Close", async () => {
    setup(async () => ({ ok: false, failure: refused("registration_pending") }));
    click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Registration pending")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /confirm/i })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Close" })).toHaveLength(2);
  });

  it("lot closed: says the bid wasn't placed and moves focus to Close", async () => {
    setup(async () => ({ ok: false, failure: refused("lot_closed") }));
    click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Bidding has closed on this lot")).toBeInTheDocument();
    expect(within(alert).getByText(/Your bid wasn't placed/)).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    await waitFor(() =>
      expect(within(dialog).getAllByRole("button", { name: "Close" }).at(-1)).toHaveFocus(),
    );
  });

  it("connection dropped: offers Try again with the same key", async () => {
    const { submitter } = setup(async () => ({ ok: false, failure: { kind: "unreachable" } }));
    click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("We couldn't confirm your bid")).toBeInTheDocument();
    click(screen.getByRole("button", { name: "Try again" }));
    const [first, second] = submitter.submit.mock.calls.map((call) => call[0].idempotencyKey);
    expect(first).toBe(second);
  });

  it("an agent: names the organisation and what is left of its limit", () => {
    setup(undefined, { accountName: "Northbank Gallery", agentLimitLeft: "18500.00" });
    expect(screen.getByText("Bidding for Northbank Gallery")).toBeInTheDocument();
    expect(screen.getByText("£18,500 left of your limit for this sale.")).toBeInTheDocument();
  });

  it("an agent over their limit is told before pressing", () => {
    setup(undefined, { agentLimitLeft: "5000.00" });
    expect(screen.getByText("This bid is over your limit")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm bid of £7,250" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("before the lot opens: only a maximum, left through the same dialog", async () => {
    const { submitter } = setup(undefined, {
      start: "maximum",
      modes: ["maximum"],
      scheduled: true,
    });
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByLabelText("Your maximum")).toBeInTheDocument();
    click(screen.getByRole("button", { name: "Confirm maximum of £7,250" }));
    expect(submitter.submit.mock.calls[0]?.[0]).toMatchObject({
      mode: "maximum",
      scheduled: true,
      maximum: "7250.00",
      legalEntityId: "entity-1",
    });
  });

  it("typing an amount: snaps down to a valid step and says so before confirming", () => {
    setup();
    click(screen.getByRole("radio", { name: /set a maximum bid/i }));
    click(screen.getByRole("button", { name: "Type an amount" }));
    const field = screen.getByLabelText("Your maximum");
    fireEvent.change(field, { target: { value: "9,100" } });
    expect(
      screen.getByText("Your maximum will be £9,000, the nearest valid step."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm maximum of £9,000" })).toBeEnabled();
    expect(screen.getByText("Most you would pay").nextElementSibling).toHaveTextContent("£11,250");
  });

  it("typing an amount below the next bid: an error on the field and no confirm", () => {
    setup();
    click(screen.getByRole("radio", { name: /set a maximum bid/i }));
    click(screen.getByRole("button", { name: "Type an amount" }));
    const field = screen.getByLabelText("Your maximum");
    fireEvent.change(field, { target: { value: "5000" } });
    expect(screen.getByText("Enter at least £7,250, the next bid.")).toBeInTheDocument();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Confirm maximum" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("typing over an agent's limit: the over-limit notice shows before confirming", () => {
    setup(undefined, { agentLimitLeft: "9000.00", accountName: "Northbank Gallery" });
    click(screen.getByRole("radio", { name: /set a maximum bid/i }));
    click(screen.getByRole("button", { name: "Type an amount" }));
    fireEvent.change(screen.getByLabelText("Your maximum"), { target: { value: "9500" } });
    expect(screen.getByText("This bid is over your limit")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Confirm maximum of £9,500/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  const askedDetails = (over: Record<string, string> = {}) => ({
    amount: "125000.00",
    reference: "9000.00",
    referenceKind: "estimate_high",
    factor: "10",
    confirmationToken: "tok-1",
    expiresAt: "2026-12-21T12:05:00Z",
    ...over,
  });

  /** Typing takes focus a frame after the field appears; let it settle, as a person's pause would. */
  async function typeLargeMaximum(value = "125,100") {
    click(screen.getByRole("radio", { name: /set a maximum bid/i }));
    click(screen.getByRole("button", { name: "Type an amount" }));
    const field = screen.getByLabelText("Your maximum");
    await waitFor(() => expect(field).toHaveFocus());
    fireEvent.change(field, { target: { value } });
  }

  describe("a large amount", () => {
    it("shows the check before anything is sent, with focus on it and no old inline notice", async () => {
      const { submitter } = setup();
      await typeLargeMaximum();
      expect(screen.queryByText("That's a very large maximum")).toBeNull();
      click(screen.getByRole("button", { name: "Confirm maximum of £125,000" }));
      expect(submitter.submit).not.toHaveBeenCalled();
      const step = await screen.findByRole("group", { name: "Check this amount" });
      const title = within(step).getByRole("heading", { name: /Check this amount/ });
      await waitFor(() => expect(title).toContainElement(document.activeElement as HTMLElement));
      // The amount sits in the title row, in tabular figures.
      expect(within(title).getByText("£125,000")).toHaveClass("tabular-nums");
      expect(
        within(step).getByText("£125,000 is more than ten times the high estimate of £9,000."),
      ).toBeInTheDocument();
      expect(
        within(step).getByText(
          "We bid for you up to £125,000, only as much as needed to keep you in the lead.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Yes, set £125,000 as my maximum" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Change amount" })).toBeEnabled();
      expect(screen.queryByText("Buyer's premium (25%)")).toBeNull();
    });

    it("names the next bid when the lot has no estimate", async () => {
      setup(undefined, { estimateHigh: null });
      await typeLargeMaximum("125,100");
      click(screen.getByRole("button", { name: "Confirm maximum of £125,000" }));
      expect(
        screen.getByText("£125,000 is more than ten times the next bid of £7,250."),
      ).toBeInTheDocument();
    });

    it("sends the snapped maximum once the bidder says yes, and places it", async () => {
      const { submitter, onPlaced } = setup();
      await typeLargeMaximum();
      click(screen.getByRole("button", { name: "Confirm maximum of £125,000" }));
      click(screen.getByRole("button", { name: "Yes, set £125,000 as my maximum" }));
      await waitFor(() => expect(onPlaced).toHaveBeenCalled());
      expect(submitter.submit).toHaveBeenCalledTimes(1);
      expect(submitter.submit.mock.calls[0]?.[0]).toMatchObject({
        mode: "maximum",
        maximum: "125000.00",
      });
      expect(submitter.submit.mock.calls[0]?.[0].largeBidConfirmation).toBeUndefined();
    });

    it("hands the server's token back once, when it asks for the amount the bidder confirmed", async () => {
      let calls = 0;
      const { submitter, onPlaced } = setup(async () => {
        calls += 1;
        return calls === 1
          ? { ok: false, failure: refused("large_bid_confirm", askedDetails()) }
          : { ok: true, bid: null };
      });
      await typeLargeMaximum();
      click(screen.getByRole("button", { name: "Confirm maximum of £125,000" }));
      click(screen.getByRole("button", { name: "Yes, set £125,000 as my maximum" }));
      await waitFor(() => expect(onPlaced).toHaveBeenCalled());
      expect(submitter.submit).toHaveBeenCalledTimes(2);
      expect(submitter.submit.mock.calls[1]?.[0]).toMatchObject({ largeBidConfirmation: "tok-1" });
      // The resend is the same bid: it carries the same key, so a lost answer is replayed.
      expect(submitter.submit.mock.calls[1]?.[0].idempotencyKey).toBe(
        submitter.submit.mock.calls[0]?.[0].idempotencyKey,
      );
    });

    it("network drop after the resend, then retry replays without a second yes", async () => {
      let calls = 0;
      const { submitter, onPlaced } = setup(async () => {
        calls += 1;
        if (calls === 1)
          return { ok: false, failure: refused("large_bid_confirm", askedDetails()) };
        if (calls === 2) return { ok: false, failure: { kind: "unreachable" } };
        return { ok: true, bid: null };
      });
      await typeLargeMaximum();
      click(screen.getByRole("button", { name: "Confirm maximum of £125,000" }));
      click(screen.getByRole("button", { name: "Yes, set £125,000 as my maximum" }));
      expect(await screen.findByText("We couldn't confirm your bid")).toBeInTheDocument();
      // The yes stands: no second check, just Try again.
      expect(screen.queryByRole("group", { name: "Check this amount" })).toBeNull();
      click(screen.getByRole("button", { name: "Try again" }));
      await waitFor(() => expect(onPlaced).toHaveBeenCalled());
      const sent = submitter.submit.mock.calls.map((call) => call[0]);
      expect(sent).toHaveLength(3);
      expect(sent[1]).toMatchObject({ largeBidConfirmation: "tok-1" });
      expect(sent[2]).toMatchObject({ largeBidConfirmation: "tok-1" });
      expect(new Set(sent.map((submission) => submission.idempotencyKey)).size).toBe(1);
    });

    it("does not bring the check back while Try again is sending", async () => {
      let calls = 0;
      let finish: (() => void) | undefined;
      const { onPlaced } = setup(async () => {
        calls += 1;
        if (calls === 1)
          return { ok: false, failure: refused("large_bid_confirm", askedDetails()) };
        if (calls === 2) return { ok: false, failure: { kind: "unreachable" } };
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
        return { ok: true, bid: null };
      });
      await typeLargeMaximum();
      click(screen.getByRole("button", { name: "Confirm maximum of £125,000" }));
      click(screen.getByRole("button", { name: "Yes, set £125,000 as my maximum" }));
      expect(await screen.findByText("We couldn't confirm your bid")).toBeInTheDocument();
      click(screen.getByRole("button", { name: "Try again" }));
      await waitFor(() => expect(finish).toBeDefined());
      // The bid is on its way: the check is not drawn, focused or read out again.
      expect(screen.queryByRole("group", { name: "Check this amount" })).toBeNull();
      finish?.();
      await waitFor(() => expect(onPlaced).toHaveBeenCalled());
    });

    it("shows the check the server asks for when the dialog did not expect one", async () => {
      const { submitter, onPlaced } = setup(
        async (submission) =>
          submission.largeBidConfirmation
            ? { ok: true, bid: null }
            : {
                ok: false,
                failure: refused(
                  "large_bid_confirm",
                  askedDetails({
                    amount: "7250.00",
                    reference: "720.00",
                    referenceKind: "next_bid",
                  }),
                ),
              },
        { estimateHigh: null },
      );
      click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
      const step = await screen.findByRole("group", { name: "Check this amount" });
      expect(
        within(step).getByText("£7,250 is more than ten times the next bid of £720."),
      ).toBeInTheDocument();
      click(screen.getByRole("button", { name: "Yes, bid £7,250" }));
      await waitFor(() => expect(onPlaced).toHaveBeenCalled());
      expect(submitter.submit.mock.calls[1]?.[0]).toMatchObject({ largeBidConfirmation: "tok-1" });
    });

    it("says the check timed out when the token was no longer good, with a fresh one to use", async () => {
      let calls = 0;
      const { submitter } = setup(async (submission) => {
        calls += 1;
        return submission.largeBidConfirmation === "tok-1" || calls === 1
          ? {
              ok: false,
              failure: refused(
                "large_bid_confirm",
                askedDetails({ confirmationToken: calls === 1 ? "tok-1" : "tok-2" }),
              ),
            }
          : { ok: true, bid: null };
      });
      await typeLargeMaximum();
      click(screen.getByRole("button", { name: "Confirm maximum of £125,000" }));
      click(screen.getByRole("button", { name: "Yes, set £125,000 as my maximum" }));
      expect(
        await screen.findByText("This check timed out. Look at the amount again and confirm it."),
      ).toBeInTheDocument();
      click(screen.getByRole("button", { name: "Yes, set £125,000 as my maximum" }));
      await waitFor(() => expect(submitter.submit).toHaveBeenCalledTimes(3));
      expect(submitter.submit.mock.calls[2]?.[0]).toMatchObject({ largeBidConfirmation: "tok-2" });
    });

    it("timed out moves focus to the step", async () => {
      let calls = 0;
      setup(async () => {
        calls += 1;
        return {
          ok: false,
          failure: refused(
            "large_bid_confirm",
            askedDetails({ confirmationToken: calls === 1 ? "tok-1" : "tok-2" }),
          ),
        };
      });
      await typeLargeMaximum();
      click(screen.getByRole("button", { name: "Confirm maximum of £125,000" }));
      const yes = screen.getByRole("button", { name: "Yes, set £125,000 as my maximum" });
      yes.focus();
      click(yes);
      await screen.findByText("This check timed out. Look at the amount again and confirm it.");
      const title = within(screen.getByRole("group", { name: "Check this amount" })).getByRole(
        "heading",
        { name: /Check this amount/ },
      );
      // Focus left the button that was pressed, so a double press cannot confirm straight through.
      await waitFor(() => expect(title).toContainElement(document.activeElement as HTMLElement));
      expect(
        screen.getByRole("button", { name: "Yes, set £125,000 as my maximum" }),
      ).not.toHaveFocus();
    });

    it("describes the step by its body and says it in the live region", async () => {
      setup();
      await typeLargeMaximum();
      click(screen.getByRole("button", { name: "Confirm maximum of £125,000" }));
      const step = await screen.findByRole("group", { name: "Check this amount" });
      const body = document.getElementById(step.getAttribute("aria-describedby") ?? "");
      expect(body).toHaveTextContent(
        "£125,000 is more than ten times the high estimate of £9,000.",
      );
      await waitFor(() =>
        expect(
          document.querySelector("output[aria-live='polite'][aria-atomic='true']")?.textContent,
        ).toContain(
          "Check this amount £125,000 is more than ten times the high estimate of £9,000.",
        ),
      );
    });

    it("goes back to the amount from Change amount, with focus on the field", async () => {
      const { submitter } = setup();
      await typeLargeMaximum();
      click(screen.getByRole("button", { name: "Confirm maximum of £125,000" }));
      click(screen.getByRole("button", { name: "Change amount" }));
      expect(screen.queryByRole("group", { name: "Check this amount" })).toBeNull();
      expect(screen.getByRole("button", { name: "Confirm maximum of £125,000" })).toBeEnabled();
      await waitFor(() => expect(screen.getByLabelText("Your maximum")).toHaveFocus());
      expect(submitter.submit).not.toHaveBeenCalled();
    });

    it("does not confirm on Enter by default: focus starts on the step, not the button", async () => {
      setup();
      await typeLargeMaximum();
      click(screen.getByRole("button", { name: "Confirm maximum of £125,000" }));
      const step = await screen.findByRole("group", { name: "Check this amount" });
      await waitFor(() =>
        expect(within(step).getByRole("heading", { name: /Check this amount/ })).toContainElement(
          document.activeElement as HTMLElement,
        ),
      );
      expect(
        screen.getByRole("button", { name: "Yes, set £125,000 as my maximum" }),
      ).not.toHaveFocus();
    });

    it("keeps the check on screen with a busy button while the bid is on its way", async () => {
      let release: (outcome: BidSubmitOutcome) => void = () => undefined;
      setup(
        () =>
          new Promise<BidSubmitOutcome>((resolve) => {
            release = resolve;
          }),
      );
      await typeLargeMaximum();
      click(screen.getByRole("button", { name: "Confirm maximum of £125,000" }));
      click(screen.getByRole("button", { name: "Yes, set £125,000 as my maximum" }));
      // The footer keeps the check's words; the confirm button is busy and the other is disabled.
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Yes, set £125,000 as my maximum" }),
        ).toHaveAttribute("data-loading"),
      );
      expect(screen.getByRole("button", { name: "Change amount" })).toBeDisabled();
      expect(screen.getByRole("group", { name: "Check this amount" })).toBeInTheDocument();
      release({ ok: true, bid: null });
    });
  });

  describe("above the lot's bidding limit", () => {
    const ceiling = { ceiling: "100000000.00", maxAllowed: "99999000.00" };

    it("explains the limit, the highest amount, and offers Change amount and client services", async () => {
      setup(async () => ({ ok: false, failure: refused("above_ceiling", ceiling) }));
      click(screen.getByRole("radio", { name: /set a maximum bid/i }));
      click(screen.getByRole("button", { name: /Confirm maximum of/ }));
      const alert = await screen.findByRole("alert");
      expect(within(alert).getByText("This amount is too high to bid online")).toBeInTheDocument();
      expect(
        within(alert).getByText(
          "lax bid accepts bids up to £100,000,000 on this lot. The highest you can bid is £99,999,000. To bid more, contact client services.",
        ),
      ).toBeInTheDocument();
      expect(within(alert).getByRole("link", { name: "Contact client services" })).toHaveAttribute(
        "href",
        "/contact",
      );
      click(within(alert).getByRole("button", { name: "Change amount" }));
      expect(screen.queryByRole("alert")).toBeNull();
      await waitFor(() => expect(screen.getByRole("combobox")).toHaveFocus());
    });

    it("says the lot is at its limit, with client services as the only way on", async () => {
      setup(async () => ({
        ok: false,
        failure: refused("above_ceiling", { ceiling: "100000000.00", reason: "lot_at_ceiling" }),
      }));
      click(screen.getByRole("button", { name: "Confirm bid of £7,250" }));
      const alert = await screen.findByRole("alert");
      expect(
        within(alert).getByText("This lot is at its online bidding limit"),
      ).toBeInTheDocument();
      expect(within(alert).queryByRole("button", { name: "Change amount" })).toBeNull();
      expect(
        within(alert).getByRole("link", { name: "Contact client services" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Confirm bid of £7,250/ })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });
  });

  it("closes from Cancel", async () => {
    const { onOpenChange } = setup();
    click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("tells the bidder when someone bids while the dialog is open", async () => {
    const { rerender, props } = setup();
    expect(screen.queryByRole("alert")).toBeNull();
    rerender(
      <LotAnnouncerProvider>
        <LotBidDialog {...props} lot={{ ...props.lot, currentPrice: "7250.00" }} />
      </LotAnnouncerProvider>,
    );
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Someone bid £7,250 first")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm bid of £7,500" })).toBeEnabled();
  });
});
