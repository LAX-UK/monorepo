import { randomUUID } from "node:crypto";
import { type Browser, type BrowserContextOptions, type Page, expect } from "@playwright/test";
import type { TestLot } from "./test-lot";

/**
 * Shared steps for the bidding journeys that run on a lot made for the run (`withTestLot`): open a
 * bidder from a saved session, find who they are, place a bid the way the lot page does, and read
 * the lot's own state from the database.
 */

import { roleAuthState } from "./auth-state";

/**
 * The saved sign-in the second bidder uses in these journeys. It has to be a person who may bid
 * with identity checks on (the stabilization run's rollout mode), and the seeded people who can
 * are the client and the organisation buyer. These journeys only send bids with it and never
 * switch its account.
 */
export const RIVAL_BIDDER_STATE = roleAuthState.buyer;

export type OpenedBidder = { page: Page; origin: string; close: () => Promise<void> };

/** A bidder in their own browser context, from a saved sign-in (the specs never sign them out). */
export async function openBidder(
  browser: Browser,
  storageState: string,
  baseURL?: string,
  /** A phone-sized or dark-themed bidder, for example. */
  contextOptions: BrowserContextOptions = {},
): Promise<OpenedBidder> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  const context = await browser.newContext({ ...contextOptions, storageState, baseURL: origin });
  return { page: await context.newPage(), origin, close: () => context.close() };
}

export async function userIdOf(page: Page): Promise<string> {
  const res = await page.request.get("/api/auth/me");
  expect(res.ok(), `/api/auth/me answered ${res.status()}`).toBe(true);
  const body = (await res.json()) as { data?: { id?: string } };
  const id = body.data?.id;
  if (!id) throw new Error("The signed-in user has no id in /api/auth/me");
  return id;
}

/** Who holds the lot's winning bid right now, or null when nobody does. */
export async function leaderOf(lot: TestLot): Promise<string | null> {
  const row = await lot.db.query<{ bidder_id: string }>(
    "select bidder_id from bid where lot_id = $1 and is_winning = true",
    [lot.id],
  );
  return row.rows[0]?.bidder_id ?? null;
}

export type LotState = { currentPrice: number; endTime: Date };

/** The lot's price and closing time as the database holds them. */
export async function lotStateOf(lot: TestLot): Promise<LotState> {
  const row = await lot.db.query<{ current_price: string; end_time: Date }>(
    "select current_price, end_time from lot where id = $1",
    [lot.id],
  );
  const found = row.rows[0];
  if (!found) throw new Error(`The test lot ${lot.id} no longer exists`);
  return { currentPrice: Number(found.current_price), endTime: found.end_time };
}

/**
 * Places a bid through the same proxy the lot page uses, as the bidder whose page is given. The
 * answer is returned so a journey can also assert a refusal.
 */
export async function bidThroughProxy(
  bidder: OpenedBidder,
  lot: TestLot,
  amount: number,
  maximum?: number,
  /** The token the server gave for this exact amount, when it asked the bidder to confirm it. */
  largeBidConfirmation?: string,
) {
  return bidder.page.request.post("/api/bff/bids", {
    headers: {
      origin: bidder.origin,
      "content-type": "application/json",
      "idempotency-key": randomUUID(),
    },
    data: {
      lotId: lot.id,
      amount,
      ...(maximum !== undefined ? { maxAutoBidAmount: maximum } : {}),
      ...(largeBidConfirmation !== undefined ? { largeBidConfirmation } : {}),
    },
    failOnStatusCode: false,
  });
}

type ProxyAnswer = Awaited<ReturnType<typeof bidThroughProxy>>;

/**
 * Places a bid that may be far above what the lot is expected to make, the way a client that
 * follows the API does: when the server asks for a confirmation (`large_bid_confirmation_required`,
 * which it does only when `BID_LARGE_CONFIRM_MODE=enforce`) the bid is sent again with the token it
 * gave; otherwise the first answer stands. Either way the bid ends up placed or refused for good.
 */
export async function bidConfirmingIfAsked(
  bidder: OpenedBidder,
  lot: TestLot,
  amount: number,
  maximum?: number,
): Promise<{ answer: ProxyAnswer; asked: boolean }> {
  const first = await bidThroughProxy(bidder, lot, amount, maximum);
  if (first.status() !== 409) return { answer: first, asked: false };
  const body = (await first.json()) as {
    code?: string;
    details?: { confirmationToken?: string };
  };
  expect(body.code).toBe("large_bid_confirmation_required");
  const token = body.details?.confirmationToken;
  expect(token, "the server's confirmation names a token").toBeTruthy();
  return { answer: await bidThroughProxy(bidder, lot, amount, maximum, token), asked: true };
}
