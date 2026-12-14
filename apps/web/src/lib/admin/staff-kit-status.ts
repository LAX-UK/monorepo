import { LOT_STATUS } from "@/lib/admin/staff-kit-status.copy";
import { lotOutcome } from "@/lib/lot/lot-outcome";
import type { StatusBadgeVariant } from "@/lib/presenters/status-presentation";
import { resolveStatusPresentation } from "@/lib/presenters/status-presentation";
import type { LotStatusContext, StatusDomain } from "@/lib/presenters/status/core";
import {
  STAFF_LOT_OUTCOME_LABEL,
  STAFF_LOT_PHASE_LABEL,
  STAFF_SALE_OVERLAY_LABEL,
  STAFF_SALE_PHASE_LABEL,
  type StaffLotPhase,
  type StaffSaleOverlay,
  type StaffSalePhase,
  type StaffSaleState,
} from "@auction/domain";
import { type StatusPresentation, humanizeStatus } from "@auction/staff-ui";
import { type AtgSellingBadge, atgLotStateLabel } from "@auction/types";

/**
 * Bid's status registries (lib/presenters/status) speak in badge variants; the staff kit speaks
 * in tones. "live" is the neutral badge with a pulsing dot, so live lots and sales read as
 * happening now and never as a withdrawn or failed record. One adapter keeps the registries the single source of each label and tone.
 */
export function toStaffStatus(variant: StatusBadgeVariant, label: string): StatusPresentation {
  if (variant === "live") return { label, tone: "live", live: true };
  return { label, tone: variant };
}

/**
 * A sale's state as staff read it on a list: one badge, from the one rule. Ring is not started,
 * dot is in progress, the live dot is happening now, check is done and alert needs a look or is
 * stopped (neutral, since a cancelled sale is stopped, not failed). Closing is still live: the
 * first lot's end has passed but lots are open.
 */
const SALE_PHASE_STATUS: Record<StaffSalePhase, StatusPresentation> = {
  draft: { label: STAFF_SALE_PHASE_LABEL.draft, tone: "neutral", shape: "ring" },
  upcoming: { label: STAFF_SALE_PHASE_LABEL.upcoming, tone: "info", shape: "dot" },
  live: { label: STAFF_SALE_PHASE_LABEL.live, tone: "live", live: true },
  closing: { label: STAFF_SALE_PHASE_LABEL.closing, tone: "live", live: true },
  bidding_closed: { label: STAFF_SALE_PHASE_LABEL.bidding_closed, tone: "warning", shape: "dot" },
  ended: { label: STAFF_SALE_PHASE_LABEL.ended, tone: "neutral", shape: "check" },
  cancelled: { label: STAFF_SALE_PHASE_LABEL.cancelled, tone: "neutral", shape: "alert" },
};

/**
 * A lot that sells on ATG, as staff read it: the state of its sale and what ATG reported of the
 * lot. Closed is a lot ATG has ended before the auction is closed, so it has no result yet; Sold
 * and Not sold come once the auction is closed.
 */
const LOT_PHASE_STATUS: Record<StaffLotPhase, StatusPresentation> = {
  upcoming: { label: STAFF_LOT_PHASE_LABEL.upcoming, tone: "info", shape: "dot" },
  live: { label: STAFF_LOT_PHASE_LABEL.live, tone: "live", live: true },
  closed: { label: STAFF_LOT_PHASE_LABEL.closed, tone: "neutral", shape: "check" },
  sold: { label: STAFF_LOT_PHASE_LABEL.sold, tone: "success" },
  not_sold: { label: STAFF_LOT_PHASE_LABEL.not_sold, tone: "neutral", shape: "check" },
};

/** The badge for a lot on ATG. */
export function staffLotPhaseStatus(phase: StaffLotPhase): StatusPresentation {
  return LOT_PHASE_STATUS[phase];
}

type CatalogueDomain =
  | "lot"
  | "sale"
  | "submission"
  | "conditionReport"
  | "onsiteEvent"
  | "saleroomSession";

/**
 * The catalogue families as staff read them. The shared registry gives drafts and scheduled
 * records the same tone; on a staff list a draft is not yet anything (neutral) and a scheduled
 * record is on its way (info), so the two never look alike. A lot that was taken out of its sale
 * reads "Withdrawn", the word staff use for the action, and a declined condition report is a
 * closed outcome rather than a failure.
 */
const CATALOGUE_STATUS: Record<CatalogueDomain, Record<string, StatusPresentation>> = {
  lot: LOT_STATUS,
  sale: {
    // The same badges as the phases below, so a sale never reads differently in two places.
    draft: SALE_PHASE_STATUS.draft,
    scheduled: { label: "Scheduled", tone: "info" },
    active: SALE_PHASE_STATUS.live,
    ended: SALE_PHASE_STATUS.ended,
    cancelled: SALE_PHASE_STATUS.cancelled,
  },
  submission: {
    draft: { label: "Draft", tone: "neutral" },
    submitted: { label: "Submitted", tone: "info" },
    under_review: { label: "Under review", tone: "warning" },
    approved: { label: "Approved", tone: "success" },
    converted: { label: "Converted to lot", tone: "success" },
    rejected: { label: "Rejected", tone: "danger" },
    withdrawn: { label: "Withdrawn", tone: "neutral" },
  },
  conditionReport: {
    requested: { label: "Requested", tone: "warning" },
    pending: { label: "Requested", tone: "warning" },
    in_progress: { label: "In progress", tone: "info" },
    fulfilled: { label: "Fulfilled", tone: "success" },
    declined: { label: "Declined", tone: "neutral" },
  },
  saleroomSession: {
    none: { label: "Not live", tone: "neutral" },
    idle: { label: "Not live", tone: "neutral" },
    pending: { label: "Not live", tone: "neutral" },
    live: { label: "Live", tone: "live", live: true },
    paused: { label: "Paused", tone: "warning" },
    ended: { label: "Closed", tone: "neutral" },
    closed: { label: "Closed", tone: "neutral" },
  },
  onsiteEvent: {
    draft: { label: "Draft", tone: "neutral" },
    published: { label: "Published", tone: "success" },
    closed: { label: "RSVPs closed", tone: "neutral" },
    cancelled: { label: "Cancelled", tone: "danger" },
  },
};

/** An overlay says the phase may no longer be true, so it takes the badge's place. */
const SALE_OVERLAY_STATUS: Record<StaffSaleOverlay, StatusPresentation> = {
  not_confirmed: { label: STAFF_SALE_OVERLAY_LABEL.not_confirmed, tone: "warning", shape: "alert" },
  changed_on_atg: {
    label: STAFF_SALE_OVERLAY_LABEL.changed_on_atg,
    tone: "warning",
    shape: "alert",
  },
};

export function staffSaleStateStatus(
  state: Pick<StaffSaleState, "phase" | "overlay">,
): StatusPresentation {
  return state.overlay ? SALE_OVERLAY_STATUS[state.overlay] : SALE_PHASE_STATUS[state.phase];
}

/** The word for a phase, as the badge reads it ("Live", "Bidding closed"). */
export function staffSalePhaseLabel(phase: StaffSalePhase): string {
  return SALE_PHASE_STATUS[phase].label;
}

function isCatalogueDomain(domain: StatusDomain): domain is CatalogueDomain {
  return domain in CATALOGUE_STATUS;
}

export type StaffStatusContext = {
  /** For an ended lot: whether it sold, so the badge reads Sold or Unsold instead of Ended. */
  lot?: LotStatusContext;
};

/**
 * Every Bid status family on the kit's five tones (neutral, info, success, warning, danger), from
 * the one registry, so a payment, payout, dispute, AML or source-of-funds status looks the same
 * on every page and in both staff tools. The catalogue families (lot, sale, submission and
 * condition report) use the staff table above. A status nobody knows yet still renders, as its
 * name in sentence case in the neutral tone.
 */
export function staffStatus(
  domain: StatusDomain,
  status: string,
  context?: StaffStatusContext,
): StatusPresentation {
  if (domain === "kyc") return staffIdentityStatus(status);
  if (isCatalogueDomain(domain)) {
    if (domain === "lot" && status === "ended") return endedLotStatus(context?.lot);
    return CATALOGUE_STATUS[domain][status] ?? { label: humanizeStatus(status), tone: "neutral" };
  }
  const presentation = resolveStatusPresentation(domain, status);
  // The registry falls back to the raw value ("pending_refund_period" or "pending refund period").
  const raw = /^[a-z]/.test(presentation.label) || presentation.label.includes("_");
  const label = raw ? humanizeStatus(status) : presentation.label;
  return toStaffStatus(presentation.variant, label);
}

/** Sold when the lot has a winner, Unsold when it closed without one, Ended when not known. */
function endedLotStatus(context: LotStatusContext | undefined): StatusPresentation {
  const outcome = lotOutcome(context);
  if (outcome === "sold") return { label: STAFF_LOT_OUTCOME_LABEL.sold, tone: "success" };
  if (outcome === "unsold") return { label: STAFF_LOT_OUTCOME_LABEL.unsold, tone: "neutral" };
  return { label: "Ended", tone: "neutral" };
}

const IDENTITY_STATUS: Record<string, StatusPresentation> = {
  approved: { label: "Verified", tone: "success" },
  pending: { label: "Submitted", tone: "warning" },
  submitted: { label: "Submitted", tone: "warning" },
  under_review: { label: "In review", tone: "warning" },
  rejected: { label: "Rejected", tone: "danger" },
  expired: { label: "Expired", tone: "warning" },
  unverified: { label: "Not verified", tone: "neutral" },
};

/**
 * A person's identity check as staff read it. Someone who never started one is "Not verified",
 * never the stored value "unverified".
 */
export function staffIdentityStatus(status: string | null | undefined): StatusPresentation {
  if (!status || status === "unknown") return { label: "Not verified", tone: "neutral" };
  return IDENTITY_STATUS[status] ?? { label: humanizeStatus(status), tone: "neutral" };
}

const IDENTITY_SESSION_STATUS: Record<string, StatusPresentation> = {
  approved: { label: "Approved", tone: "success" },
  declined: { label: "Declined", tone: "danger" },
  resubmission_requested: { label: "Resubmission requested", tone: "warning" },
  review: { label: "In review", tone: "warning" },
  expired: { label: "Expired", tone: "neutral" },
  abandoned: { label: "Abandoned", tone: "neutral" },
  created: { label: "Started", tone: "info" },
  started: { label: "Started", tone: "info" },
  submitted: { label: "Submitted", tone: "info" },
};

/** One identity check (a verification session) with the provider, as staff read its outcome. */
export function staffIdentitySessionStatus(status: string): StatusPresentation {
  return IDENTITY_SESSION_STATUS[status] ?? { label: humanizeStatus(status), tone: "neutral" };
}

/** A guest on an event's list: arrived at the door, or still expected. */
export function staffArrivalStatus(arrived: boolean): StatusPresentation {
  return arrived
    ? { label: "Arrived", tone: "success" }
    : { label: "Not arrived", tone: "neutral" };
}

const TELEPHONE_BOOKING_STATUS: Record<string, StatusPresentation> = {
  requested: { label: "Requested", tone: "warning" },
  confirmed: { label: "Confirmed", tone: "info" },
  in_progress: { label: "In progress", tone: "info", live: true },
  completed: { label: "Completed", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

/** A telephone bidding line: asked for, confirmed, being worked now, finished or cancelled. */
export function staffTelephoneBookingStatus(status: string): StatusPresentation {
  return TELEPHONE_BOOKING_STATUS[status] ?? { label: humanizeStatus(status), tone: "neutral" };
}

/**
 * A sale's room as the hub reads it. A room still open after its sale has ended needs someone to
 * close it, which matters more than the fact that it is live.
 */
export function staffSaleroomRoomStatus(
  sessionStatus: string,
  options: { saleEnded?: boolean } = {},
): StatusPresentation {
  const open = sessionStatus === "live" || sessionStatus === "paused";
  if (open && options.saleEnded) return { label: "Needs closing", tone: "warning" };
  return staffStatus("saleroomSession", sessionStatus);
}

/**
 * One lot in the run order. Sold, passed and withdrawn each have their own word and tone, so
 * they never differ by colour alone. Lots still to come carry no badge.
 */
export function staffRunwayLotStatus(outcome: string): StatusPresentation | null {
  switch (outcome) {
    case "on_block":
      return { label: "On the block", tone: "live", live: true };
    case "sold":
      return { label: "Sold", tone: "success" };
    case "no_sale":
      return { label: "Passed", tone: "neutral" };
    case "skipped":
      return { label: "Withdrawn", tone: "danger" };
    case "next":
      return { label: "Up next", tone: "info" };
    default:
      return null;
  }
}

const ATG_AUCTION_STATUS: Record<string, StatusPresentation> = {
  pending: { label: "Pending", tone: "neutral" },
  created: { label: "On ATG as a draft", tone: "info" },
  approved: { label: "Approved", tone: "info" },
  published: { label: "Published", tone: "success" },
  closed: { label: "Closed", tone: "neutral" },
};

/** A sale's auction on the ATG White Label; null when it has not been pushed. */
export function staffAtgAuctionStatus(status: string | null | undefined): StatusPresentation {
  if (!status) return { label: "Not on ATG", tone: "neutral" };
  return ATG_AUCTION_STATUS[status] ?? { label: humanizeStatus(status), tone: "neutral" };
}

const ATG_DOCUMENTED_LOT_TONE: Record<string, StatusPresentation["tone"]> = {
  "Not yet offered": "neutral",
  Offered: "info",
  "Not sold": "neutral",
  Sold: "success",
};

/**
 * One lot's state on ATG, from the fields the sync records. The label comes from the shared
 * `atgLotStateLabel` (a documented GetLots code wins, then sold or the bid count), the same one
 * the lot header's "On ATG" badge uses.
 */
export function staffAtgLotStatus(lot: {
  atgLotId: string | null;
  lastError: string | null;
  sold: boolean | null;
  numberOfBids: number | null;
  remoteStatus: string | null;
}): StatusPresentation {
  if (lot.lastError) return { label: "Sync error", tone: "danger" };
  if (!lot.atgLotId) return { label: "Not pushed", tone: "neutral" };
  const label = atgLotStateLabel(lot) ?? "On ATG";
  return { label, tone: ATG_DOCUMENTED_LOT_TONE[label] ?? "info" };
}

/**
 * Where a sale or lot sells, beside its status: lax bid in the neutral tone, ATG in info, and a
 * lot whose ATG sync failed in danger. The label comes from the shared ownership helpers.
 */
export function staffSellingPlatformStatus(
  badge: AtgSellingBadge,
  options: { syncError?: boolean } = {},
): StatusPresentation {
  if (badge.platform === "lax") return { label: badge.label, tone: "neutral" };
  return { label: badge.label, tone: options.syncError ? "danger" : "info" };
}
