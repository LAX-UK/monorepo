import type {
  AtgAuctionType,
  AtgOwnershipState,
  AtgRemoteStatus,
  SaleStatus,
} from "@auction/types";
import { type AtgSalePhase, atgSalePhaseOf } from "./atg-sale-phase.js";
import type { SaleBiddingPlatform } from "./sale-bidding-platform.js";

/** Up to this age since the last ATG check, the state is fresh. */
export const ATG_FRESH_MAX_AGE_MS = 10 * 60_000;
/** Past this age the state is "not confirmed"; between the two it is late. */
export const ATG_STALE_AFTER_MS = 60 * 60_000;
/** ATG keeps being polled this long after an auction closes; older closed auctions are final. */
export const ATG_POLL_AFTER_CLOSE_MS = 7 * 24 * 60 * 60_000;

/** Dates are compared as instants, so a string and a Date of the same moment agree. */
type DateInput = Date | string;

export type StaffSalePhase =
  | "draft"
  | "upcoming"
  | "live"
  | "closing"
  | "bidding_closed"
  | "ended"
  | "cancelled";

/** The groups a sale counts in for tabs and cards, in the order staff read them. */
export const STAFF_SALE_BUCKETS = ["draft", "upcoming", "live", "ended", "cancelled"] as const;

/** The group a sale counts in for tabs and cards. Follows the phase only. */
export type StaffSaleBucket = (typeof STAFF_SALE_BUCKETS)[number];

export type StaffSaleOverlay = "not_confirmed" | "changed_on_atg";

export type StaffSaleFreshness = "fresh" | "late" | "stale" | "sync_off";

/** Where a draft linked to ATG, but not owned by it, stands on ATG. */
export type StaffSaleAtgStep =
  | "not_sent"
  | "send_failed"
  | "awaiting_approval"
  | "approved"
  | "closed_unsold";

/**
 * What the rule reads. Everything about ATG is optional: a sale that never touched ATG carries
 * none of it. The remote facts (`atgRemote*`) are what the poll last read of the auction itself;
 * null means "not read yet" and never raises a warning.
 */
type SaleStaffStateBase = {
  status: SaleStatus;
  startTime: DateInput;
  endTime: DateInput;
  /** The sale's saleroom session is paused. Only LAX sales have one. */
  roomPaused?: boolean | undefined;
  atgLinked?: boolean | undefined;
  atgApprovedAt?: DateInput | null | undefined;
  atgClosedAt?: DateInput | null | undefined;
  atgBiddingClosed?: boolean | undefined;
  atgLotCount?: number | undefined;
  atgEndedLotCount?: number | undefined;
  atgSoldLotCount?: number | undefined;
  atgPublishedAt?: DateInput | null | undefined;
  atgLastPolledAt?: DateInput | null | undefined;
  /** The last push or poll left an error. */
  atgHasSyncError?: boolean | undefined;
  /** False where the ATG integration is switched off: nothing is polled, so nothing is stale. */
  atgSyncEnabled: boolean;
  atgRemoteCheckedAt?: DateInput | null | undefined;
  atgRemotePublished?: boolean | null | undefined;
  atgRemoteMissingAt?: DateInput | null | undefined;
  /** The start and end ATG holds for the auction, as the poll last read them; display only. */
  atgRemoteStartsAt?: DateInput | null | undefined;
  atgRemoteEndsAt?: DateInput | null | undefined;
};

/** A sale ATG owns: its auction is published, or closed with lots sold. Nothing else is owned. */
export type AtgOwnedStaffStateFacts = SaleStaffStateBase & {
  sellingPlatform: "atg";
  atgRemoteStatus: "published" | "closed";
};

/** Any other sale. `atgRemoteStatus` says where a linked draft stands on ATG. */
export type OtherStaffStateFacts = SaleStaffStateBase & {
  sellingPlatform?: Exclude<AtgOwnershipState, "atg"> | undefined;
  atgRemoteStatus?: AtgRemoteStatus | null | undefined;
};

export type SaleStaffStateFacts = AtgOwnedStaffStateFacts | OtherStaffStateFacts;

/**
 * What a staff read of a sale carries for its state: the facts the rule reads, and how the auction
 * runs on ATG, which only the Ends wording needs (null where the sale has no ATG link).
 */
export type SaleStaffRead = {
  state: SaleStaffStateFacts;
  atgAuctionType: AtgAuctionType | null;
};

export type StaffSaleState = {
  runsOn: SaleBiddingPlatform;
  phase: StaffSalePhase;
  bucket: StaffSaleBucket;
  /** A display overlay: it never changes the phase or the bucket. */
  overlay?: StaffSaleOverlay;
  /** Set for sales ATG owns, when the age of the last check can be judged. */
  freshness?: StaffSaleFreshness;
  atgStep?: StaffSaleAtgStep;
  /** An ATG-owned sale with no lots on ATG, while upcoming or live. Later, "ready to close" covers it. */
  noLotsOnAtg?: boolean;
};

const BUCKET_OF_PHASE: Record<StaffSalePhase, StaffSaleBucket> = {
  draft: "draft",
  upcoming: "upcoming",
  live: "live",
  closing: "live",
  bidding_closed: "live",
  ended: "ended",
  cancelled: "cancelled",
};

const PHASE_OF_LAX_STATUS: Record<SaleStatus, StaffSalePhase> = {
  draft: "draft",
  scheduled: "upcoming",
  active: "live",
  ended: "ended",
  cancelled: "cancelled",
};

const PHASE_OF_ATG_PHASE: Record<AtgSalePhase, StaffSalePhase> = {
  before: "upcoming",
  live: "live",
  closing: "closing",
  finished: "bidding_closed",
  ended: "ended",
};

/** The bucket of a sale LAX itself runs, from its stored status. */
export function staffSaleBucketOfStatus(status: SaleStatus): StaffSaleBucket {
  return BUCKET_OF_PHASE[PHASE_OF_LAX_STATUS[status]];
}

/**
 * The one rule for the state staff see. For a sale ATG owns the state comes from what LAX last
 * read from ATG, never from LAX's own draft; any other sale takes its state from LAX. Freshness
 * and "changed on ATG" are overlays for the badge and never move a sale between buckets.
 */
export function saleStaffState(facts: SaleStaffStateFacts, now: Date): StaffSaleState {
  if (facts.sellingPlatform === "atg") return atgOwnedState(facts, now);
  const phase = PHASE_OF_LAX_STATUS[facts.status];
  const atgStep = facts.status === "draft" ? atgStepOf(facts) : undefined;
  return {
    runsOn: "lax",
    phase,
    bucket: BUCKET_OF_PHASE[phase],
    ...(atgStep ? { atgStep } : {}),
  };
}

function atgOwnedState(facts: AtgOwnedStaffStateFacts, now: Date): StaffSaleState {
  const phase = atgOwnedPhase(facts, now);
  const freshness = atgFreshness(facts, now);
  const overlay = atgOverlay(facts, freshness);
  return {
    runsOn: "atg",
    phase,
    bucket: BUCKET_OF_PHASE[phase],
    ...(overlay ? { overlay } : {}),
    ...(freshness ? { freshness } : {}),
    ...(facts.atgLotCount === 0 && (phase === "upcoming" || phase === "live")
      ? { noLotsOnAtg: true }
      : {}),
  };
}

/**
 * The public phase, except for a sale with no lots on ATG: no lot can end, so the shared phase
 * would stay `closing` for ever. Past its end time such a sale reads `bidding_closed`.
 */
function atgOwnedPhase(facts: AtgOwnedStaffStateFacts, now: Date): StaffSalePhase {
  const phase = atgSalePhaseOf(
    {
      startTime: facts.startTime,
      endTime: facts.endTime,
      ended: facts.atgRemoteStatus === "closed",
      biddingClosed: facts.atgBiddingClosed,
    },
    now,
  );
  if (phase === "closing" && facts.atgLotCount === 0) return "bidding_closed";
  return PHASE_OF_ATG_PHASE[phase];
}

/**
 * "Changed on ATG" wins over "not confirmed": the auction read shows a change, whatever the age
 * of the lot data. It applies only while LAX holds the auction as published; ATG's answers about
 * an auction LAX has closed never count.
 */
function atgOverlay(
  facts: SaleStaffStateFacts,
  freshness: StaffSaleFreshness | undefined,
): StaffSaleOverlay | undefined {
  const gone = facts.atgRemotePublished === false || facts.atgRemoteMissingAt != null;
  if (facts.atgRemoteStatus === "published" && gone) return "changed_on_atg";
  return freshness === "stale" ? "not_confirmed" : undefined;
}

/** Age is measured from the later of the publish and the last poll, so a new auction reads fresh. */
function atgFreshness(facts: SaleStaffStateFacts, now: Date): StaffSaleFreshness | undefined {
  if (!facts.atgSyncEnabled) return "sync_off";
  if (!isPolled(facts, now)) return undefined;
  const checkedAt = latest(facts.atgPublishedAt, facts.atgLastPolledAt);
  if (checkedAt === null) return undefined;
  const age = now.getTime() - checkedAt;
  if (age <= ATG_FRESH_MAX_AGE_MS) return "fresh";
  return age <= ATG_STALE_AFTER_MS ? "late" : "stale";
}

/** ATG is polled for published auctions and for a week after close; an old closed one is final. */
function isPolled(facts: SaleStaffStateFacts, now: Date): boolean {
  if (facts.atgRemoteStatus === "published") return true;
  if (facts.atgClosedAt == null) return false;
  return now.getTime() - new Date(facts.atgClosedAt).getTime() <= ATG_POLL_AFTER_CLOSE_MS;
}

function latest(...dates: Array<DateInput | null | undefined>): number | null {
  const times = dates.flatMap((d) => (d == null ? [] : [new Date(d).getTime()]));
  return times.length === 0 ? null : Math.max(...times);
}

/**
 * Where a draft linked to ATG stands there. The sync records approval in `atgApprovedAt` and never
 * writes an `approved` remote status, so the timestamp is read as well as the status.
 */
function atgStepOf(facts: SaleStaffStateFacts): StaffSaleAtgStep | undefined {
  if (!facts.atgLinked) return undefined;
  switch (facts.atgRemoteStatus) {
    case "pending":
      return facts.atgHasSyncError ? "send_failed" : "not_sent";
    case "created":
      return facts.atgApprovedAt != null ? "approved" : "awaiting_approval";
    case "approved":
      return "approved";
    case "closed":
      return "closed_unsold";
    default:
      return undefined;
  }
}

/** What "needs setup" reads of a sale: its own fields, its lot count and where ATG holds it. */
export type SaleSetupFacts = {
  status: SaleStatus;
  startTime?: DateInput | null | undefined;
  endTime?: DateInput | null | undefined;
  deliveryMode?: string | null | undefined;
  /** A venue is set: a location name or a venue record. */
  hasVenue: boolean;
  lotCount: number;
  sellingPlatform?: AtgOwnershipState | undefined;
  atgLinked?: boolean | undefined;
  atgRemoteStatus?: AtgRemoteStatus | null | undefined;
  atgClosedAt?: DateInput | null | undefined;
};

/**
 * A draft that still has to be finished before it can be published on lax.bid. Sales ATG owns or
 * still holds are left out: their catalogue is set up on ATG's side. So is an ATG auction that
 * ended with nothing sold, until staff give the sale a start time after the ATG close.
 */
export function saleNeedsSetup(sale: SaleSetupFacts): boolean {
  if (sale.status !== "draft") return false;
  if (atgHoldsSale(sale)) return false;
  if (sale.lotCount === 0) return true;
  if (!sale.startTime || !sale.endTime) return true;
  return sale.deliveryMode === "onsite" && !sale.hasVenue;
}

function atgHoldsSale(sale: SaleSetupFacts): boolean {
  if (sale.sellingPlatform === "atg") return true;
  if (!sale.atgLinked) return false;
  if (sale.atgRemoteStatus !== "closed") return true;
  if (sale.atgClosedAt == null || !sale.startTime) return true;
  return new Date(sale.startTime).getTime() <= new Date(sale.atgClosedAt).getTime();
}
