import type { SaleCancelledAudience } from "@auction/branding";
import type { PartnerClosingDay } from "@auction/domain/partner-closing-today";
import type { EmailMoment, ZoneNote } from "./moment.js";
import type { EssentialLotVars, OptOutableLotVars, TemplateDomainSlice } from "./shared.js";

const names = [
  "bid-outbid",
  "lot-won",
  "lot-ended-seller",
  "lot-fulfilment-update",
  "proxy-cancelled-notice",
  "lot-voided-notice",
  "lot-withdrawal-declined-notice",
  "watched-lot-reminder",
  "lot-closing-soon",
  "partner-closing-today",
  "sale-registration-decision-notice",
  "bidding-limit-changed-notice",
  "sale-cancelled-notice",
] as const;

type BiddingTemplateName = (typeof names)[number];

type BiddingTemplateVars = {
  "bid-outbid": EssentialLotVars & {
    /** Formatted for display ("£1,250.00"); left out when the amount is unknown. */
    currentBid?: string | null;
  };
  "lot-won": EssentialLotVars & {
    /** Formatted for display; left out when the amount is unknown. */
    winningBid?: string | null;
    /** Checkout for this lot. */
    paymentUrl?: string | null;
    hammerPrice?: string;
    totalDue?: string;
  };
  "lot-ended-seller": OptOutableLotVars & {
    outcome: "sold" | "unsold";
    /** Formatted for display ("£1,250.00"); present when the lot sold. */
    hammerPrice?: string | null;
    /** Where the seller reviews the result: their consignments in Bid. */
    saleUrl?: string | null;
  };
  "lot-fulfilment-update": {
    userName?: string | null;
    lotTitle: string;
    /** What happened to the lot, as a heading, and what it means for the buyer. */
    heading: string;
    message: string;
    /** The buyer's purchase in Bid. */
    purchaseUrl: string;
  };
  "proxy-cancelled-notice": {
    userName?: string | null;
    lotTitle: string;
    reason: string;
    supportContactEmail: string;
  };
  /** Staff approved or declined a request to bid in a sale. */
  "sale-registration-decision-notice": {
    userName?: string | null;
    saleTitle: string;
    decision: "approved" | "declined";
    /** Staff-written explanation of a decline, shown as written. */
    reason?: string | null;
    /** Formatted for display ("£5,000.00"); present when an approval carries a limit. */
    bidLimit?: string | null;
    /** The bidder's paddle for the sale, shown on an approval; left out when none was assigned. */
    paddleNumber?: number | null;
    /** The sale in Bid. */
    saleUrl: string;
    supportContactEmail: string;
  };
  /** A sale was cancelled; what it means depends on how the person was involved. */
  "sale-cancelled-notice": {
    userName?: string | null;
    saleTitle: string;
    audience: SaleCancelledAudience;
    supportContactEmail: string;
  };
  /** A bidding limit changed for a sale registration or for an organisation. */
  "bidding-limit-changed-notice": {
    recipientFirstName?: string | null;
    /** What the limit applies to: "sale" for one registration, "organisation" for all bidding. */
    scope: "sale" | "organisation";
    /** Sale title or organisation name. */
    scopeName: string;
    /** Formatted for display; null when there was no limit. */
    previousLimit?: string | null;
    /** Formatted for display; null when the limit was removed. */
    newLimit?: string | null;
    supportContactEmail: string;
  };
  "lot-voided-notice": {
    recipientFirstName?: string | null;
    lotTitle: string;
    reason: string;
    supportContactEmail: string;
  };
  "lot-withdrawal-declined-notice": {
    recipientFirstName?: string | null;
    lotTitle: string;
    /** Staff-written explanation, shown as written. */
    reason: string;
    supportContactEmail: string;
  };
  /** The reminder a person set on a watched lot, with their note. */
  "watched-lot-reminder": OptOutableLotVars & {
    kind: "sale_start" | "day_before_close" | "hour_before_close";
    note?: string | null;
    /** When the lot closes: the sale's own clock, then the recipient's local time if different. */
    closesAt?: EmailMoment | null;
    /** Where the local time comes from; present only when a local time is shown. */
    zoneNote?: ZoneNote | null;
  };
  /**
   * The morning a sale on the partner platform starts closing, or the morning before when it starts
   * early, to people watching its lots. One email per person per sale. Not sent until it is
   * switched on.
   */
  "partner-closing-today": {
    userName?: string | null;
    saleTitle: string;
    /** The sale's page on lax bid. */
    saleUrl: string;
    /** The sale's page on the partner's site, where the button goes. */
    partnerSaleUrl: string;
    /** The day lots start closing, seen from the day the email is sent. */
    closingDay: PartnerClosingDay;
    /** When the first lot closes, as "19:00" UK time. */
    ukTime: string;
    /** The same moment with the recipient's own time; given only when their zone differs. */
    closesFrom?: EmailMoment | null;
    zoneNote?: ZoneNote | null;
    /** The watched lots in this sale (up to 5), in lot order; at least one. */
    lots: PartnerClosingTodayLot[];
    /** Watched lots of the sale left out of the list. */
    moreCount?: number;
    /** Adds the sign-in sentence, where signing in there with the lax account works. */
    signInWithAccount?: boolean;
    unsubscribeUrl: string;
    manageUrl?: string | null;
  };
  /**
   * About an hour before a timed lot closes. One lot gets the full layout; two or more are a
   * list. Not sent yet.
   */
  "lot-closing-soon": {
    userName?: string | null;
    /** The lots, soonest close first; at least one (up to 5 are listed). */
    lots: ClosingSoonLot[];
    /** Lots closing in the same run that are left out of the list ("and 2 more"). */
    moreCount?: number;
    /** Where the local times come from; present only when a local time is shown. */
    zoneNote?: ZoneNote | null;
    /** Switches this email type off. */
    unsubscribeUrl: string;
    /** Where the person manages email preferences (Settings, Alerts). */
    manageUrl?: string | null;
  };
};

/** One watched lot in the "Closing starts today" email. */
export type PartnerClosingTodayLot = {
  lotTitle: string;
  lotNumber: number | null;
  /** The lot's page on lax bid. */
  lotUrl: string;
  imageUrl?: string | null;
  /** "Estimate £2,000 to £3,000", or the starting price. */
  priceLine: string;
};

/** Where a person stands on a lot, read when the email is built. */
export type ClosingSoonStanding = "leading" | "outbid" | "not_bid";

/** One lot in a closing-soon email. */
export type ClosingSoonLot = {
  lotTitle: string;
  lotUrl: string;
  /** The lot's main picture; the block still reads without it. */
  imageUrl?: string | null;
  /** Formatted for display ("£1,250.00"); null or left out when nobody has bid. */
  currentBid?: string | null;
  /** The person's own highest bid, formatted; left out when they have not bid. */
  yourBid?: string | null;
  standing: ClosingSoonStanding;
  /** The close: the sale's own clock, then the recipient's local time if different. */
  closesAt: EmailMoment;
};

export const biddingTemplates = {
  names,
  vars: {} as BiddingTemplateVars,
  recipientResolution: {
    "bid-outbid": "live",
    "lot-won": "live",
    "lot-ended-seller": "live",
    "lot-fulfilment-update": "live",
    "proxy-cancelled-notice": "live",
    "sale-registration-decision-notice": "live",
    "bidding-limit-changed-notice": "live",
    "sale-cancelled-notice": "live",
    "lot-voided-notice": "live",
    "lot-withdrawal-declined-notice": "live",
    "watched-lot-reminder": "live",
    "lot-closing-soon": "live",
    "partner-closing-today": "live",
  },
} satisfies TemplateDomainSlice<BiddingTemplateName, BiddingTemplateVars>;

export type { BiddingTemplateName, BiddingTemplateVars };
