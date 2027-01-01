/**
 * Dashboard-facing DTOs — pages and view-models import from here, not from `*.server.ts`.
 * Keeps the composition root (`getServerDataContainer`) decoupled from HTTP module boundaries.
 */
import type { ArtistAlertCriteria } from "@auction/domain";
import type { Bid, Lot, WatchedLotAtgSale } from "@auction/types";

export type BidWithLot = {
  bid: Bid;
  lot: Lot | null;
  /** The member who placed the bid, on an organisation's list; absent on a person's own. */
  placedBy?: { userId: string; name: string | null } | null;
};

/** A maximum left on a lot before it opens, kept until the lot opens and it is bid for the bidder. */
export type ScheduledMaximum = {
  id: string;
  lotId: string;
  /** The member who left it. */
  userId: string;
  /** The account it was left for. */
  buyerLegalEntityId: string;
  maxAmount: string;
  placedAt: Date;
  /** The member's name; only a staff read of a lot's maximums carries it. */
  bidderName?: string | null;
};

export type ScheduledMaximumWithLot = {
  maximum: ScheduledMaximum;
  lot: Lot | null;
  /** The member who left it, on an organisation's list; absent on a person's own. */
  placedBy?: { userId: string; name: string | null } | null;
};

export type WatchlistWithLotRow = {
  watchlistId: string;
  lotId: string;
  createdAt: Date;
  lot: Lot | null;
  /** Set when the lot's sale is on a partner platform; "unreadable" when its facts did not parse. */
  atgSale?: WatchedLotAtgSale | { listing: "unreadable" };
};

export type WatchlistListParams = {
  sort?: "addedDesc" | "endingSoon" | "priceAsc" | "priceDesc";
  status?: "active" | "scheduled" | "ended";
  categoryIds?: string[];
};

export type ArtistFollowRow = {
  watchlistId: string;
  artistId: string;
  createdAt: Date;
  /** What the person wants to hear about; every field empty means each new lot by the artist. */
  alert: ArtistAlertCriteria;
};

/** Mirrors API `KycStatusSummary` (dates as ISO strings over the wire). */
export type KycUserFeedbackDto = {
  headline: string;
  detail: string | null;
  action: "start" | "continue" | "retry" | "wait" | "none";
  reasonCode: number | null;
  decisionStatus: string | null;
  needsResubmit: boolean;
};

export type KycStatusSummaryDto = {
  status: "unverified" | "pending" | "approved" | "rejected";
  verifiedAt: string | null;
  latestSessionId: string | null;
  latestSessionStatus: "created" | "requires_input" | "processing" | "verified" | "canceled" | null;
  feedback: KycUserFeedbackDto;
  pendingExposure: { total: number; currency: string };
  thresholdAmount: number;
  thresholdCurrency: string;
  requiresKyc: boolean;
};

export type OrgOnboardingResumeVm = {
  entityId: string;
  displayName: string;
  resumeHref: string;
};

export type { ProfileAddressRow } from "@/lib/data/dto/profile-dtos";
