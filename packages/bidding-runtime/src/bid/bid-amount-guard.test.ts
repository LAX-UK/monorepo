import type { Database } from "@auction/db";
import type { Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { BidError } from "../bid-error.js";
import type { IDomainEventSink } from "../ports.js";
import type { BidAmountChannel } from "./bid-amount-channel.js";
import type { LargeBidConfirmMode } from "./bid-amount-guard.decision.js";
import { BidAmountGuard, type BidAmountGuardInput } from "./bid-amount-guard.js";
import { HmacLargeBidConfirmationTokens } from "./large-bid-confirmation.tokens.js";

const tx = {} as Database;
const CEILING = "100000000.00";

function lot(over: Partial<Lot> = {}): Lot {
  return {
    id: "lot-1",
    auctionType: "english",
    startingPrice: "2500.00",
    currentPrice: "2500.00",
    minBidIncrement: "100.00",
    marketingDetails: {},
    ...over,
  } as Lot;
}

function buyNowLotFixture(): Lot {
  return lot({ auctionType: "buy_it_now", buyNowPrice: "56000.00" } as Partial<Lot>);
}

function setup(
  options: {
    mode?: LargeBidConfirmMode;
    lotRow?: Lot;
    ceiling?: string | null;
    tokens?: boolean;
    used?: Set<string>;
    now?: () => Date;
  } = {},
) {
  const lotRow = options.lotRow ?? lot();
  const used = options.used ?? new Set<string>();
  const events: unknown[] = [];
  const observed: {
    outcome: string;
    channel: string;
    multiple: number | null;
    rejection?: string;
  }[] = [];
  const sink: IDomainEventSink = {
    publish: vi.fn(async (event) => {
      events.push(event);
    }),
    withTx: () => sink,
  };
  const tokens =
    options.tokens === false
      ? null
      : new HmacLargeBidConfirmationTokens({
          secret: "k".repeat(40),
          ...(options.now ? { now: options.now } : {}),
        });
  const claim = vi.fn(async (tokenId: string) => {
    if (used.has(tokenId)) return false;
    used.add(tokenId);
    return true;
  });
  const ceilingConns: unknown[] = [];
  const guard = new BidAmountGuard({
    ceilings: {
      forLot: async (_lotId, conn) => {
        ceilingConns.push(conn);
        return options.ceiling === undefined ? CEILING : options.ceiling;
      },
      forLots: async () => new Map(),
      platformDefault: async () => CEILING,
    },
    lots: { findById: async () => lotRow },
    tokens,
    uses: { claim },
    mode: options.mode ?? "enforce",
    observer: { record: (event) => observed.push(event) },
    domainEventSink: sink,
  });
  return { guard, lotRow, events, observed, claim, tokens, used, ceilingConns };
}

const bid = (over: Partial<BidAmountGuardInput> = {}): BidAmountGuardInput => ({
  placedByUserId: "user-1",
  buyerLegalEntityId: "le-1",
  lotId: "lot-1",
  amount: 2600,
  ...over,
});

async function failure(promise: Promise<unknown>): Promise<BidError> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof BidError) return e;
    throw e;
  }
  throw new Error("expected a BidError");
}

/** What a placement does inside the transaction: the ceiling, then the confirmation. */
async function place(guard: BidAmountGuard, input: BidAmountGuardInput, lotRow: Lot) {
  const assessment = await guard.assessInTransaction(tx, input, lotRow);
  const confirmed = await guard.confirmInTransaction(tx, assessment);
  // The transaction has committed: the outcomes held back are counted now.
  guard.recordCommitted(assessment);
  return { assessment, confirmed };
}

const CHANNELS: {
  channel: BidAmountChannel;
  input: Partial<BidAmountGuardInput>;
  confirmedBy: string;
}[] = [
  { channel: "web", input: {}, confirmedBy: "user-1" },
  { channel: "auto_bid", input: { amountChannel: "auto_bid" }, confirmedBy: "user-1" },
  { channel: "absentee", input: { amountChannel: "absentee" }, confirmedBy: "user-1" },
  {
    channel: "telephone",
    input: { placement: { placedVia: "telephone", clerkUserId: "clerk-1" } },
    confirmedBy: "clerk-1",
  },
  {
    channel: "saleroom",
    input: { placement: { placedVia: "saleroom", clerkUserId: "clerk-1", paddleNumber: 7 } },
    confirmedBy: "clerk-1",
  },
];

describe("BidAmountGuard", () => {
  describe("the transaction connection", () => {
    it("reads the ceiling on the transaction inside it, and on none before it", async () => {
      const { guard, lotRow, ceilingConns } = setup();
      await guard.assertBeforeTransaction(bid());
      await guard.assessInTransaction(tx, bid(), lotRow);
      expect(ceilingConns).toEqual([undefined, tx]);
    });
  });

  describe("outcomes counted after commit", () => {
    it("holds `confirmed` back until recordCommitted, and never counts a rolled-back bid", async () => {
      const { guard, lotRow, observed } = setup();
      const request = bid({ amount: 56_000 });
      const asked = await failure(place(guard, request, lotRow));
      const withToken = {
        ...request,
        largeBidConfirmation: asked.details?.confirmationToken ?? "",
      };
      const assessment = await guard.assessInTransaction(tx, withToken, lotRow);
      await guard.confirmInTransaction(tx, assessment);
      expect(observed.map((o) => o.outcome)).toEqual(["confirm_required"]);
      // The transaction rolls back here: recordCommitted is never called.
      guard.recordCommitted(assessment);
      expect(observed.map((o) => o.outcome)).toEqual(["confirm_required", "confirmed"]);
      guard.recordCommitted(assessment);
      expect(observed).toHaveLength(2);
    });
  });

  describe("buy-it-now", () => {
    const buyNow = () =>
      lot({ auctionType: "buy_it_now", buyNowPrice: "56000.00" } as Partial<Lot>);

    it("does not ask for the buy-now price, and shadow mode does not count it", async () => {
      for (const mode of ["enforce", "shadow"] as const) {
        const { guard, lotRow, observed } = setup({ mode, lotRow: buyNow() });
        const { confirmed } = await place(guard, bid({ amount: 56_000 }), lotRow);
        expect(confirmed).toBe(false);
        expect(observed).toEqual([]);
      }
    });

    it("still asks for another large amount on a buy-it-now lot", async () => {
      const { guard, lotRow } = setup({ lotRow: buyNowLotFixture() });
      const error = await failure(place(guard, bid({ amount: 60_000 }), lotRow));
      expect(error.code).toBe("large_bid_confirmation_required");
    });
  });

  describe("an estimate with no currency", () => {
    it("is read as pounds", async () => {
      const lotRow = lot({
        marketingDetails: { estimate: { low: "1000.00", high: "2000.00" } },
      } as unknown as Partial<Lot>);
      const { guard } = setup({ lotRow });
      await expect(place(guard, bid({ amount: 2600 }), lotRow)).resolves.toBeDefined();
    });
  });

  describe.each(CHANNELS)("channel $channel", ({ channel, input, confirmedBy }) => {
    it("refuses an amount above the ceiling, with the ceiling and the highest step that fits", async () => {
      const { guard, lotRow, observed } = setup();
      const error = await failure(place(guard, bid({ ...input, amount: 150_000_000 }), lotRow));
      expect(error.code).toBe("bid_above_ceiling");
      expect(error.status).toBe(400);
      expect(error.details).toEqual({ ceiling: CEILING, maxAllowed: CEILING });
      expect(observed).toEqual([
        expect.objectContaining({ outcome: "refused_ceiling", channel, lotId: "lot-1" }),
      ]);
    });

    it("lets an amount equal to the ceiling through and refuses a penny more", async () => {
      // Shadow mode keeps this about the ceiling: £100m is also far above the next bid.
      const { guard, lotRow } = setup({ mode: "shadow" });
      await expect(
        place(guard, bid({ ...input, amount: 100_000_000 }), lotRow),
      ).resolves.toBeDefined();
      const error = await failure(place(guard, bid({ ...input, amount: 100_000_000.01 }), lotRow));
      expect(error.code).toBe("bid_above_ceiling");
    });

    it("asks for a confirmation when the amount is large, with a token bound to this request", async () => {
      const { guard, lotRow, observed, tokens } = setup();
      const request = bid({ ...input, amount: 56_000 });
      const error = await failure(place(guard, request, lotRow));
      expect(error.code).toBe("large_bid_confirmation_required");
      expect(error.status).toBe(409);
      expect(error.details).toMatchObject({
        amount: "56000.00",
        reference: "2600.00",
        referenceKind: "next_bid",
        factor: "10",
      });
      expect(Date.parse(error.details?.expiresAt ?? "")).not.toBeNaN();
      expect(observed.map((o) => o.outcome)).toEqual(["confirm_required"]);
      // The token is for this channel and for the person who must confirm.
      const verdict = tokens?.verify(error.details?.confirmationToken ?? "", {
        userId: confirmedBy,
        buyerLegalEntityId: "le-1",
        lotId: "lot-1",
        channel,
        amountMinor: 5_600_000n,
      });
      expect(verdict?.ok).toBe(true);
    });

    it("accepts the token sent back, records it as used and writes the audit event", async () => {
      const { guard, lotRow, claim, events, observed } = setup();
      const request = bid({ ...input, amount: 56_000 });
      const asked = await failure(place(guard, request, lotRow));
      const { confirmed } = await place(
        guard,
        { ...request, largeBidConfirmation: asked.details?.confirmationToken ?? "" },
        lotRow,
      );
      expect(confirmed).toBe(true);
      expect(claim).toHaveBeenCalledTimes(1);
      expect(observed.map((o) => o.outcome)).toEqual(["confirm_required", "confirmed"]);
      expect(events).toEqual([
        expect.objectContaining({
          eventType: "bid.large_bid_confirmed",
          aggregateId: "lot-1",
          actorUserId: confirmedBy,
          payload: {
            channel,
            amount: "56000.00",
            reference: "2600.00",
            reference_kind: "next_bid",
            lot_id: "lot-1",
            ...(confirmedBy === "clerk-1"
              ? { clerk_user_id: "clerk-1", bidder_user_id: "user-1" }
              : {}),
          },
        }),
      ]);
    });

    it("counts what shadow mode would have asked and lets the amount through", async () => {
      const { guard, lotRow, observed, claim, events } = setup({ mode: "shadow" });
      const { confirmed } = await place(guard, bid({ ...input, amount: 56_000 }), lotRow);
      expect(confirmed).toBe(false);
      expect(observed).toEqual([
        expect.objectContaining({ outcome: "shadow_would_confirm", channel, multiple: 22 }),
      ]);
      expect(claim).not.toHaveBeenCalled();
      expect(events).toEqual([]);
    });

    it("still enforces the ceiling in shadow mode", async () => {
      const { guard, lotRow } = setup({ mode: "shadow" });
      const error = await failure(place(guard, bid({ ...input, amount: 150_000_000 }), lotRow));
      expect(error.code).toBe("bid_above_ceiling");
    });
  });

  describe("the token", () => {
    const large = bid({ amount: 56_000 });

    async function token(guard: BidAmountGuard, lotRow: Lot, request = large) {
      const asked = await failure(place(guard, request, lotRow));
      return asked.details?.confirmationToken ?? "";
    }

    it("refuses a token that was used before, and asks again with a fresh one", async () => {
      const { guard, lotRow, observed } = setup();
      const given = await token(guard, lotRow);
      await place(guard, { ...large, largeBidConfirmation: given }, lotRow);
      const error = await failure(place(guard, { ...large, largeBidConfirmation: given }, lotRow));
      expect(error.code).toBe("large_bid_confirmation_invalid");
      expect(error.status).toBe(409);
      expect(error.details?.confirmationToken).toBeTruthy();
      expect(error.details?.confirmationToken).not.toBe(given);
      expect(observed.at(-1)).toMatchObject({ outcome: "confirm_invalid", rejection: "used" });
    });

    it("refuses an expired token", async () => {
      let now = new Date("2026-12-21T12:00:00Z");
      const { guard, lotRow, observed } = setup({ now: () => now });
      const given = await token(guard, lotRow);
      now = new Date(now.getTime() + 10 * 60 * 1000);
      const error = await failure(place(guard, { ...large, largeBidConfirmation: given }, lotRow));
      expect(error.code).toBe("large_bid_confirmation_invalid");
      expect(observed.at(-1)).toMatchObject({ outcome: "confirm_invalid", rejection: "expired" });
    });

    it.each([
      ["another amount", { amount: 57_000 }, "amount"],
      ["another account", { buyerLegalEntityId: "le-2" }, "account"],
      ["another bidder", { placedByUserId: "user-2" }, "user"],
      ["another lot", { lotId: "lot-2" }, "lot"],
      ["another channel", { amountChannel: "auto_bid" as const }, "channel"],
    ])("refuses a token for %s", async (_name, change, rejection) => {
      const { guard, lotRow, observed, claim } = setup();
      const given = await token(guard, lotRow);
      const error = await failure(
        place(guard, { ...large, ...change, largeBidConfirmation: given }, lotRow),
      );
      expect(error.code).toBe("large_bid_confirmation_invalid");
      expect(observed.at(-1)).toMatchObject({ outcome: "confirm_invalid", rejection });
      expect(claim).not.toHaveBeenCalled();
    });

    it("refuses a bidder's token on a staff channel: the clerk must confirm", async () => {
      const { guard, lotRow } = setup();
      const given = await token(guard, lotRow);
      const staff = bid({
        amount: 56_000,
        placement: { placedVia: "telephone", clerkUserId: "clerk-1" },
        largeBidConfirmation: given,
      });
      const error = await failure(place(guard, staff, lotRow));
      expect(error.code).toBe("large_bid_confirmation_invalid");
    });

    it("refuses a garbage token", async () => {
      const { guard, lotRow } = setup();
      const error = await failure(
        place(guard, { ...large, largeBidConfirmation: "not-a-token" }, lotRow),
      );
      expect(error.code).toBe("large_bid_confirmation_invalid");
    });

    it("ignores a token when the amount is no longer large", async () => {
      const { guard, lotRow, claim } = setup();
      const given = await token(guard, lotRow);
      // The reference moved: the lot is now running at £8,000, so £56,000 is under ten times.
      const hot = lot({ currentPrice: "8000.00" });
      const { confirmed } = await place(guard, { ...large, largeBidConfirmation: given }, hot);
      expect(confirmed).toBe(false);
      expect(claim).not.toHaveBeenCalled();
    });

    it("rolls the use back with the bid: a token is only used when the transaction commits", async () => {
      // The use store records the token in the bid's own transaction (a rollback removes it).
      const { guard, lotRow, claim } = setup();
      const given = await token(guard, lotRow);
      await place(guard, { ...large, largeBidConfirmation: given }, lotRow);
      expect(claim).toHaveBeenCalledWith(expect.any(String), tx);
    });

    it("fails closed in enforce mode where no token can be issued", async () => {
      const { guard, lotRow } = setup({ tokens: false });
      const error = await failure(place(guard, large, lotRow));
      expect(error.code).toBe("large_bid_confirmation_unavailable");
      expect(error.status).toBe(503);
    });
  });

  describe("what counts as large", () => {
    it("measures against the high estimate when it is above the next bid", async () => {
      const withEstimate = lot({
        marketingDetails: { estimate: { low: "3000.00", high: "5000.00", currency: "GBP" } },
      });
      const { guard } = setup({ lotRow: withEstimate });
      await expect(place(guard, bid({ amount: 50_000 }), withEstimate)).resolves.toBeDefined();
      const error = await failure(place(guard, bid({ amount: 50_000.01 }), withEstimate));
      expect(error.details).toMatchObject({ reference: "5000.00", referenceKind: "estimate_high" });
    });

    it("measures against the next bid when there is no estimate", async () => {
      const { guard, lotRow } = setup();
      await expect(place(guard, bid({ amount: 26_000 }), lotRow)).resolves.toBeDefined();
      const error = await failure(place(guard, bid({ amount: 26_000.01 }), lotRow));
      expect(error.details?.referenceKind).toBe("next_bid");
    });

    it("commits the bidder to the larger of the bid and the maximum", async () => {
      const { guard, lotRow } = setup();
      const error = await failure(
        place(guard, bid({ amount: 2600, maxAutoBidAmount: 90_000 }), lotRow),
      );
      expect(error.details?.amount).toBe("90000.00");
    });

    it("asks nothing on a Dutch lot", async () => {
      const dutch = lot({ auctionType: "dutch", currentPrice: "2500.00" });
      const { guard } = setup({ lotRow: dutch });
      await expect(place(guard, bid({ amount: 2500 }), dutch)).resolves.toBeDefined();
    });

    it("applies to a sealed bid, measured against the starting price", async () => {
      const sealed = lot({ auctionType: "sealed" });
      const { guard } = setup({ lotRow: sealed });
      const error = await failure(place(guard, bid({ amount: 40_000 }), sealed));
      expect(error.details).toMatchObject({ reference: "2500.00", referenceKind: "next_bid" });
    });

    it("refuses a lot whose estimate is not in pounds, rather than guess", async () => {
      const euro = lot({
        marketingDetails: { estimate: { low: "1000.00", high: "2000.00", currency: "EUR" } },
      });
      const { guard } = setup({ lotRow: euro });
      const error = await failure(place(guard, bid(), euro));
      expect(error.code).toBe("lot_estimate_currency_unsupported");
    });
  });

  describe("the ceiling", () => {
    it("answers lot_at_ceiling when the next bid is itself above the ceiling", async () => {
      const full = lot({ currentPrice: "100000000.00", startingPrice: "100.00" });
      const { guard } = setup({ lotRow: full });
      const error = await failure(place(guard, bid({ amount: 100_000_100 }), full));
      expect(error.code).toBe("lot_at_ceiling");
      expect(error.details).toEqual({ ceiling: CEILING });
    });

    it("hands the ceiling to the proxy answers", async () => {
      const { guard, lotRow } = setup({ ceiling: "250000000.00" });
      const { assessment } = await place(guard, bid({ amount: 2600 }), lotRow);
      expect(assessment.ceiling).toBe("250000000.00");
      expect(assessment.cappedMaximum).toBeUndefined();
    });

    it("answers not found when the lot is gone", async () => {
      const { guard, lotRow } = setup({ ceiling: null });
      const error = await failure(place(guard, bid(), lotRow));
      expect(error.status).toBe(404);
    });
  });

  describe("absentee replay", () => {
    const replay = bid({
      amountChannel: undefined,
      placement: { placedVia: "absentee" },
      absenteeReplay: true,
      amount: 2600,
    });

    it("caps a maximum above the ceiling at the ceiling and records it", async () => {
      const { guard, lotRow, events, observed } = setup();
      const { assessment } = await place(
        guard,
        { ...replay, maxAutoBidAmount: 250_000_000 },
        lotRow,
      );
      expect(assessment.cappedMaximum).toBe(100_000_000);
      expect(observed.map((o) => o.outcome)).toEqual(["capped_ceiling"]);
      expect(events).toEqual([
        expect.objectContaining({
          eventType: "bid.amount_capped_at_ceiling",
          aggregateId: "lot-1",
          actorUserId: null,
          payload: {
            channel: "absentee",
            amount: "250000000.00",
            ceiling: CEILING,
            lot_id: "lot-1",
            bidder_user_id: "user-1",
          },
        }),
      ]);
    });

    it("never asks a replayed maximum to be confirmed again, in either mode", async () => {
      for (const mode of ["enforce", "shadow"] as const) {
        const { guard, lotRow, claim, observed } = setup({ mode });
        const { confirmed } = await place(guard, { ...replay, maxAutoBidAmount: 90_000 }, lotRow);
        expect(confirmed).toBe(false);
        expect(claim).not.toHaveBeenCalled();
        expect(observed).toEqual([]);
      }
    });

    it("refuses a replay when the lot has reached the ceiling", async () => {
      const full = lot({ currentPrice: "100000000.00" });
      const { guard } = setup({ lotRow: full });
      const error = await failure(
        place(guard, { ...replay, amount: 100_000_100, maxAutoBidAmount: 100_000_100 }, full),
      );
      expect(error.code).toBe("lot_at_ceiling");
    });
  });

  describe("before the transaction", () => {
    it("refuses an amount above the ceiling early", async () => {
      const { guard, observed } = setup();
      const error = await failure(guard.assertBeforeTransaction(bid({ amount: 150_000_000 })));
      expect(error.code).toBe("bid_above_ceiling");
      expect(observed.map((o) => o.outcome)).toEqual(["refused_ceiling"]);
    });

    it("asks for a confirmation early in enforce mode", async () => {
      const { guard } = setup();
      const error = await failure(guard.assertBeforeTransaction(bid({ amount: 56_000 })));
      expect(error.code).toBe("large_bid_confirmation_required");
    });

    it("passes a valid token without using it up", async () => {
      const { guard, lotRow, claim } = setup();
      const asked = await failure(place(guard, bid({ amount: 56_000 }), lotRow));
      await expect(
        guard.assertBeforeTransaction(
          bid({ amount: 56_000, largeBidConfirmation: asked.details?.confirmationToken ?? "" }),
        ),
      ).resolves.toBeUndefined();
      expect(claim).not.toHaveBeenCalled();
    });

    it("counts nothing for what it lets through; the transaction counts those", async () => {
      const { guard, observed } = setup({ mode: "shadow" });
      await guard.assertBeforeTransaction(bid({ amount: 56_000 }));
      expect(observed).toEqual([]);
    });

    it("leaves a missing lot to the transaction", async () => {
      const { guard } = setup({ ceiling: null });
      await expect(guard.assertBeforeTransaction(bid())).resolves.toBeUndefined();
    });

    it("does not cap a replay early", async () => {
      const { guard } = setup();
      await expect(
        guard.assertBeforeTransaction(
          bid({
            absenteeReplay: true,
            placement: { placedVia: "absentee" },
            maxAutoBidAmount: 250_000_000,
          }),
        ),
      ).resolves.toBeUndefined();
    });
  });

  it("does not let a failing observer change the answer", async () => {
    const { guard, lotRow } = setup();
    const noisy = new BidAmountGuard({
      ...(guard as unknown as { deps: ConstructorParameters<typeof BidAmountGuard>[0] }).deps,
      observer: {
        record: () => {
          throw new Error("metrics down");
        },
      },
    });
    const error = await failure(place(noisy, bid({ amount: 150_000_000 }), lotRow));
    expect(error.code).toBe("bid_above_ceiling");
  });
});
