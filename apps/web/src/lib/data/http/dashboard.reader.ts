import "server-only";

import { throwIfNotOk } from "@/lib/dashboard/dashboard-fetch-errors";
import type {
  ArtistFollowRow,
  BidWithLot,
  ScheduledMaximumWithLot,
  WatchlistListParams,
  WatchlistWithLotRow,
} from "@/lib/data/dto/dashboard-dtos";
import { authedServerFetch } from "@/lib/data/http/authed-fetch.server";
import {
  artistFollowRowSchema,
  bidWithLotRowSchema,
  portfolioRowSchema,
  scheduledMaximumRowSchema,
  watchlistWithLotRowSchema,
} from "@/lib/data/http/dashboard.schema";
import { readJsonBody, readListEnvelope } from "@/lib/data/http/envelope";
import { X_LEGAL_ENTITY_ID_HEADER } from "@/lib/legal-entity/client-acting-context";
import type { PortfolioRow } from "@auction/types";

export type {
  ArtistFollowRow,
  BidWithLot,
  WatchlistListParams,
  WatchlistWithLotRow,
} from "@/lib/data/dto/dashboard-dtos";

export async function getServerMyBids(): Promise<BidWithLot[]> {
  const res = await authedServerFetch("/users/me/bids");
  await throwIfNotOk(res, "bids");
  const body = await readJsonBody(res);
  const { rows } = readListEnvelope(body, bidWithLotRowSchema, "GET /users/me/bids");
  return rows;
}

/** The maximums the person left on lots that have not opened yet. */
export async function getServerMyScheduledMaximums(): Promise<ScheduledMaximumWithLot[]> {
  const res = await authedServerFetch("/users/me/absentee-bids");
  await throwIfNotOk(res, "bids");
  const body = await readJsonBody(res);
  return readListEnvelope(body, scheduledMaximumRowSchema, "GET /users/me/absentee-bids").rows;
}

export async function getServerMyPortfolio(): Promise<PortfolioRow[]> {
  const res = await authedServerFetch("/users/me/portfolio");
  await throwIfNotOk(res, "portfolio");
  const body = await readJsonBody(res);
  const { rows } = readListEnvelope(body, portfolioRowSchema, "GET /users/me/portfolio");
  return rows;
}

/** Sends the request for one account, whatever the acting cookie says. */
function forAccount(accountId: string): RequestInit {
  return { headers: { [X_LEGAL_ENTITY_ID_HEADER]: accountId } };
}

/**
 * Bids placed for an organisation, as far as the member's role follows them (everyone's for
 * owners and admins, their own for buyer agents). The API refuses other roles.
 */
export async function getServerAccountBids(accountId: string): Promise<BidWithLot[]> {
  const res = await authedServerFetch("/users/me/account/bids", forAccount(accountId));
  await throwIfNotOk(res, "bids");
  const body = await readJsonBody(res);
  return readListEnvelope(body, bidWithLotRowSchema, "GET /users/me/account/bids").rows;
}

/** Maximums left for an organisation on lots that have not opened yet, as far as the role follows. */
export async function getServerAccountScheduledMaximums(
  accountId: string,
): Promise<ScheduledMaximumWithLot[]> {
  const res = await authedServerFetch("/users/me/account/absentee-bids", forAccount(accountId));
  await throwIfNotOk(res, "bids");
  const body = await readJsonBody(res);
  return readListEnvelope(body, scheduledMaximumRowSchema, "GET /users/me/account/absentee-bids")
    .rows;
}

/** Lots won for an organisation with their payment state (a buyer agent's own wins). */
export async function getServerAccountPurchases(accountId: string): Promise<PortfolioRow[]> {
  const res = await authedServerFetch("/users/me/account/purchases", forAccount(accountId));
  await throwIfNotOk(res, "portfolio");
  const body = await readJsonBody(res);
  return readListEnvelope(body, portfolioRowSchema, "GET /users/me/account/purchases").rows;
}

export async function getServerMyWatchlist(
  params: WatchlistListParams = {},
): Promise<WatchlistWithLotRow[]> {
  const qs = new URLSearchParams();
  if (params.sort) qs.set("sort", params.sort);
  if (params.status) qs.set("status", params.status);
  if (params.categoryIds?.length) qs.set("categoryIds", params.categoryIds.join(","));
  const suffix = qs.size > 0 ? `?${qs.toString()}` : "";
  const res = await authedServerFetch(`/users/me/watchlist${suffix}`);
  await throwIfNotOk(res, "watchlist");
  const body = await readJsonBody(res);
  const { rows } = readListEnvelope(body, watchlistWithLotRowSchema, "GET /users/me/watchlist");
  return rows;
}

export async function getServerMyArtistFollows(): Promise<ArtistFollowRow[]> {
  const res = await authedServerFetch("/users/me/artist-watchlist");
  await throwIfNotOk(res, "artistFollow");
  const body = await readJsonBody(res);
  const { rows } = readListEnvelope(body, artistFollowRowSchema, "GET /users/me/artist-watchlist");
  return rows;
}
