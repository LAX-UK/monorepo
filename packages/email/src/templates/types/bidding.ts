import type { SaleCancelledAudience } from "@auction/branding";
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
    /** When the invoice is due, from the stored invoice; left out until one is raised. */
    due?: EmailMoment | null;
    /** Says where the local time under `due` comes from. */
    zoneNote?: ZoneNote | null;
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
  },
} satisfies TemplateDomainSlice<BiddingTemplateName, BiddingTemplateVars>;

export type { BiddingTemplateName, BiddingTemplateVars };
