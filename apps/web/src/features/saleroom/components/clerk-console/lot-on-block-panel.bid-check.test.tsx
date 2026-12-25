import { LotOnBlockPanel } from "@/features/saleroom/components/clerk-console/lot-on-block-panel";
import { setClerkCommandFetchForTests } from "@/features/saleroom/lib/clerk-commands.client";
import type { ClerkLotLiveBidState } from "@/hooks/use-clerk-lot-live-price";
import type {
  AdminPaddleRosterEntry,
  AdminTelephoneBookingRow,
} from "@/lib/data/http/admin.server";
import type { Lot } from "@auction/types";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Render-level: the clerk's inline confirm and the ceiling refusal, through the real bid entry
 * hook, the real command client and a fake transport that answers the way the API does.
 */

vi.mock("@/lib/ui/notify", () => ({
  notify: { error: vi.fn(), success: vi.fn(), loading: vi.fn() },
}));

const liveBid: ClerkLotLiveBidState = {
  currentPrice: "4500.00",
  bidCount: 3,
  leaderUserId: null,
  leaderAmount: null,
  placedVia: null,
  leaderLabel: null,
};

const lot = {
  id: "lot-1",
  saleId: "sale-1",
  lotNumber: 1,
  title: "Lot one",
  status: "active",
  currentPrice: "4500",
  startingPrice: "2500.00",
  minBidIncrement: "100.00",
  winnerId: null,
  marketingDetails: { estimate: { low: "3000.00", high: "5000.00", currency: "GBP" } },
} as unknown as Lot;

const roster = [{ paddleNumber: 142, displayName: "Jane Doe" }] as AdminPaddleRosterEntry[];
const bookings = [
  {
    id: "booking-1",
    userId: "user-1",
    buyerLegalEntityId: "le-1",
    userName: "Tel buyer",
    userEmail: null,
    status: "confirmed",
    lotIds: ["lot-1"],
  },
] as unknown as AdminTelephoneBookingRow[];

const askDetails = {
  amount: "56000.00",
  reference: "5000.00",
  referenceKind: "estimate_high",
  factor: "10",
  confirmationToken: "tok-1",
  expiresAt: "2026-12-25T12:05:00Z",
};

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function setup(...answers: Response[]) {
  const queue = [...answers];
  const fetch = vi.fn(async (_input: string, _init: RequestInit) => {
    return queue.shift() ?? answer(201, { data: { id: "bid-1" } });
  });
  setClerkCommandFetchForTests(fetch);
  const user = userEvent.setup();
  render(
    <LotOnBlockPanel
      saleId="sale-1"
      currentLotId="lot-1"
      lots={[lot]}
      telephoneBookings={bookings}
      paddleRoster={roster}
      liveBid={liveBid}
      sessionLive
      sessionStatus="live"
    />,
  );
  const sent = (call: number) => JSON.parse(String(fetch.mock.calls[call]?.[1]?.body));
  return { fetch, user, sent };
}

const paddleNumber = () => screen.getByLabelText("Paddle number");
const paddleAmount = () => document.getElementById("paddle-bid-amount-sale-1") as HTMLInputElement;
const telephoneAmount = () =>
  document.getElementById("telephone-bid-amount-sale-1") as HTMLInputElement;

async function typePaddleBid(user: ReturnType<typeof userEvent.setup>, amount: string) {
  await user.clear(paddleNumber());
  await user.type(paddleNumber(), "142");
  await user.clear(paddleAmount());
  await user.type(paddleAmount(), amount);
}

const warning = "£56,000 is more than ten times the high estimate (£5,000).";

beforeAll(() => {
  // The line picker is a Radix select, which jsdom lacks three pointer and scroll methods for.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
});
beforeEach(() => {
  sessionStorage.clear();
});
afterEach(() => {
  setClerkCommandFetchForTests(null);
});

describe("the clerk's inline confirm", () => {
  it("places an ordinary bid with no extra step", async () => {
    const { fetch, user, sent } = setup();
    await typePaddleBid(user, "4600");
    await user.keyboard("{Enter}");

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(sent(0)).toMatchObject({ paddleNumber: 142, amount: 4600 });
    expect(sent(0).largeBidConfirmation).toBeUndefined();
    expect(screen.queryByText(/more than ten times/)).not.toBeInTheDocument();
  });

  it("asks inline for a large amount, sends nothing, and moves focus to the warning", async () => {
    const { fetch, user } = setup();
    await typePaddleBid(user, "56000");
    await user.keyboard("{Enter}");

    const notice = await screen.findByRole("status", { name: warning });
    expect(fetch).not.toHaveBeenCalled();
    // The warning is a polite status region, not an alert: it must not cut across the call-out.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(within(notice).getByText(warning)).toHaveFocus();
    // The Place button gives way to the two answers; Enter alone does not confirm.
    expect(screen.queryByRole("button", { name: "Place paddle bid" })).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("names the amount in the confirming button, and is keyboard first", async () => {
    const { fetch, user, sent } = setup(
      answer(409, {
        error: "Confirm this amount",
        code: "large_bid_confirmation_required",
        details: askDetails,
      }),
    );
    await typePaddleBid(user, "56000");
    await user.keyboard("{Enter}");
    await screen.findByRole("status", { name: warning });

    // Title, then the primary button: one Tab, one Enter.
    await user.tab();
    expect(screen.getByRole("button", { name: "Yes, enter £56,000" })).toHaveFocus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(sent(0).largeBidConfirmation).toBeUndefined();
    expect(sent(1)).toMatchObject({ amount: 56000, largeBidConfirmation: "tok-1" });
    // Both sends are one bid: the same key.
    expect(sent(1).idempotencyKey).toBe(sent(0).idempotencyKey);
    // Placed: the check is gone and the form is ready for the next bid.
    await waitFor(() => expect(screen.queryByText(warning)).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Place paddle bid" })).toBeInTheDocument();
    expect(paddleAmount()).toHaveValue("");
  });

  it("changes the amount: the check goes, focus returns to the amount, and the key is new", async () => {
    const { fetch, user, sent } = setup();
    await typePaddleBid(user, "56000");
    await user.keyboard("{Enter}");
    await screen.findByRole("status", { name: warning });

    await user.click(screen.getByRole("button", { name: "Change amount" }));
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    await waitFor(() => expect(paddleAmount()).toHaveFocus());
    expect(paddleAmount()).toHaveValue("56000");

    await user.clear(paddleAmount());
    await user.type(paddleAmount(), "4600{Enter}");
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(sent(0)).toMatchObject({ amount: 4600 });
    expect(sent(0).largeBidConfirmation).toBeUndefined();
  });

  it("says the check timed out when the server's token no longer matched, and asks again", async () => {
    const { user, fetch, sent } = setup(
      answer(409, {
        error: "Confirm",
        code: "large_bid_confirmation_required",
        details: askDetails,
      }),
      answer(409, {
        error: "Timed out",
        code: "large_bid_confirmation_invalid",
        details: { ...askDetails, confirmationToken: "tok-2" },
      }),
    );
    await typePaddleBid(user, "56000");
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("button", { name: "Yes, enter £56,000" }));

    expect(
      await screen.findByText("This check timed out. Look at the amount again and confirm it."),
    ).toBeInTheDocument();
    // The re-asked warning takes focus again, so it is heard again.
    await waitFor(() => expect(screen.getByText(warning)).toHaveFocus());
    expect(fetch).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole("button", { name: "Yes, enter £56,000" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    expect(sent(2).largeBidConfirmation).toBe("tok-2");
    expect(sent(2).idempotencyKey).not.toBe(sent(1).idempotencyKey);
  });

  it("confirms a telephone bid the same way, under the telephone form", async () => {
    const { fetch, user, sent } = setup(
      answer(409, {
        error: "Confirm",
        code: "large_bid_confirmation_required",
        details: askDetails,
      }),
    );
    await user.click(screen.getByRole("combobox", { name: "Telephone line" }));
    await user.click(await screen.findByRole("option", { name: "Tel buyer" }));
    await user.type(telephoneAmount(), "56000");
    await user.click(screen.getByRole("button", { name: "Place telephone bid" }));

    const notice = await screen.findByRole("status", { name: warning });
    expect(screen.getByRole("button", { name: "Place paddle bid" })).toBeInTheDocument();
    expect(notice).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Yes, enter £56,000" }));

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(fetch.mock.calls[1]?.[0]).toContain("/admin/saleroom/telephone-bids");
    expect(sent(1)).toMatchObject({
      amount: 56000,
      telephoneBookingId: "booking-1",
      largeBidConfirmation: "tok-1",
    });
  });
});

describe("the ceiling refusal", () => {
  const ceilingRefusal = { kind: "ceiling", limit: "100000000.00", available: "99999000.00" };

  it("says the design's words as an alert, with no yes to press", async () => {
    const { user } = setup(
      answer(400, {
        error: "Bid is above the bid ceiling",
        code: "bid_above_ceiling",
        refusal: ceilingRefusal,
        details: { ceiling: "100000000.00", maxAllowed: "99999000.00" },
      }),
    );
    await typePaddleBid(user, "150000000");
    await user.keyboard("{Enter}");
    // The console does not know the ceiling, so it asks first, as the bidder's dialog does; the
    // server then refuses the confirmed amount, whatever the token.
    await user.click(await screen.findByRole("button", { name: "Yes, enter £150,000,000" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Paddle 142's bid wasn't placed");
    expect(alert).toHaveTextContent(
      "£150,000,000 is over this lot's bid ceiling of £100,000,000. A sales manager can raise it in the lot's bidding settings.",
    );
    expect(screen.queryByRole("button", { name: /^Yes, enter/ })).not.toBeInTheDocument();
    // The form is still there to change the amount.
    expect(screen.getByRole("button", { name: "Place paddle bid" })).toBeInTheDocument();
  });

  it("says the lot is at its ceiling when even the next bid is over it", async () => {
    const { user } = setup(
      answer(400, {
        error: "Lot is at its bid ceiling",
        code: "lot_at_ceiling",
        refusal: { kind: "ceiling", limit: "100000000.00", available: null },
        details: { ceiling: "100000000.00" },
      }),
    );
    await typePaddleBid(user, "4600");
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The next bid would be over this lot's bid ceiling of £100,000,000. A sales manager can raise it in the lot's bidding settings.",
    );
  });

  it("clears the refusal when the clerk changes the amount", async () => {
    const { user } = setup(
      answer(400, {
        error: "Bid is above the bid ceiling",
        code: "bid_above_ceiling",
        refusal: ceilingRefusal,
        details: { ceiling: "100000000.00" },
      }),
    );
    await typePaddleBid(user, "150000000");
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("button", { name: "Yes, enter £150,000,000" }));
    await screen.findByRole("alert");
    await user.type(paddleAmount(), "0");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("a bid on its way", () => {
  /** A transport that answers when the test says, so the bid can be caught mid-flight. */
  function setupHeld() {
    const waiting: Array<(response: Response) => void> = [];
    const fetch = vi.fn(
      (_input: string, _init: RequestInit) =>
        new Promise<Response>((resolve) => {
          waiting.push(resolve);
        }),
    );
    setClerkCommandFetchForTests(fetch);
    const user = userEvent.setup();
    render(
      <LotOnBlockPanel
        saleId="sale-1"
        currentLotId="lot-1"
        lots={[lot]}
        telephoneBookings={bookings}
        paddleRoster={roster}
        liveBid={liveBid}
        sessionLive
        sessionStatus="live"
      />,
    );
    return {
      fetch,
      user,
      answer: (index: number, response: Response) => waiting[index]?.(response),
    };
  }

  it("sends once when Enter is pressed again before the answer", async () => {
    const { fetch, user, answer: reply } = setupHeld();
    await typePaddleBid(user, "4600");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await user.keyboard("{Enter}{Enter}");
    expect(fetch).toHaveBeenCalledTimes(1);

    reply(0, answer(201, { data: { id: "bid-1" } }));
    await waitFor(() => expect(paddleAmount()).toHaveValue(""));
  });

  it("sends once when Yes is clicked twice, and returns focus to the amount when it settles", async () => {
    const { fetch, user, answer: reply } = setupHeld();
    await typePaddleBid(user, "56000");
    await user.keyboard("{Enter}");
    const yes = await screen.findByRole("button", { name: "Yes, enter £56,000" });
    await user.dblClick(yes);

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    reply(0, answer(201, { data: { id: "bid-1" } }));
    await waitFor(() => expect(paddleAmount()).toHaveFocus());
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
  });

  it("returns focus to the telephone amount after a telephone yes", async () => {
    const { user, answer: reply } = setupHeld();
    await user.click(screen.getByRole("combobox", { name: "Telephone line" }));
    await user.click(await screen.findByRole("option", { name: "Tel buyer" }));
    await user.type(telephoneAmount(), "56000");
    await user.click(screen.getByRole("button", { name: "Place telephone bid" }));
    await user.click(await screen.findByRole("button", { name: "Yes, enter £56,000" }));

    reply(0, answer(201, { data: { id: "bid-1" } }));
    await waitFor(() => expect(telephoneAmount()).toHaveFocus());
  });
});

describe("a bid the lot refused outright", () => {
  it("shows a refusal with the server's words, not an unknown outcome", async () => {
    const { user } = setup(
      answer(400, {
        error: "This lot cannot take bids online because its estimate is not in pounds.",
        code: "lot_estimate_currency_unsupported",
      }),
    );
    await typePaddleBid(user, "4600");
    await user.keyboard("{Enter}");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Paddle 142's bid wasn't placed");
    expect(alert).toHaveTextContent(
      "This lot cannot take bids online because its estimate is not in pounds.",
    );
  });
});
